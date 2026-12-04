import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../libs/database/src/prisma.service.js';
import {
  AuthorizationService,
  permissions,
} from '../libs/domain/src/access/authorization.service.js';
import { AuditService } from '../libs/domain/src/audit/audit.service.js';
import { StoredObjectsService } from '../libs/domain/src/documents/stored-objects.service.js';
import { DocumentLifecycleService } from '../libs/domain/src/documents/document-lifecycle.service.js';
import { TemplateVersionsService } from '../libs/domain/src/documents/template-versions.service.js';
import { ApprovalsService } from '../libs/domain/src/workflow/approvals.service.js';
import { TasksService } from '../libs/domain/src/workflow/tasks.service.js';
import { TemplateSnapshotsService } from '../libs/domain/src/ai/template-snapshots.service.js';
import { AiResultsService } from '../libs/domain/src/ai/ai-results.service.js';
import { DocumentRelationsService } from '../libs/domain/src/documents/document-relations.service.js';
import { PeopleService } from '../libs/domain/src/access/people.service.js';
import { RecoveryService } from '../apps/ai-analysis-worker/src/recovery/recovery.service.js';

const testUrl = process.env.VITALITY_DOMAIN_TEST_DATABASE_URL;
const sha = 'a'.repeat(64);

describe.skipIf(!testUrl)(
  'document workflow against migrated PostgreSQL',
  () => {
    let db: PrismaService;
    let authorization: AuthorizationService;
    let documents: DocumentLifecycleService;
    let templates: TemplateVersionsService;
    let approvals: ApprovalsService;
    let tasks: TasksService;
    let snapshots: TemplateSnapshotsService;
    let departmentId: string;
    let actors: { userId: string; employeeId: string }[];

    beforeAll(async () => {
      const url = new URL(testUrl!);
      if (
        !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
        !/^\/vitality_domain_test_[a-z0-9]+$/.test(url.pathname)
      ) {
        throw new Error(
          'Use an isolated local database named vitality_domain_test_<id>',
        );
      }
      db = new PrismaService({ connUrl: testUrl } as never);
      await db.$connect();
      authorization = new AuthorizationService(db);
      const audit = new AuditService();
      const objects = new StoredObjectsService();
      documents = new DocumentLifecycleService(
        db,
        authorization,
        audit,
        objects,
      );
      templates = new TemplateVersionsService(
        db,
        authorization,
        audit,
        objects,
      );
      approvals = new ApprovalsService(db, authorization, audit);
      tasks = new TasksService(db, authorization, audit);
      snapshots = new TemplateSnapshotsService(db, authorization, audit);

      const dept = await db.department.create({
        data: { code: randomUUID(), title: 'Test department' },
      });
      departmentId = dept.id;
      const position = await db.position.create({
        data: { code: randomUUID(), title: 'Test position' },
      });
      const role = await db.role.create({
        data: {
          code: randomUUID(),
          title: 'Test role',
          permissions: {
            create: permissions.map((permissionCode) => ({ permissionCode })),
          },
        },
      });
      actors = [];
      for (const name of ['Author', 'Approver', 'Replacement']) {
        const id = randomUUID();
        await db.user.create({
          data: { id, email: id + '@example.test', name },
        });
        const employee = await db.employee.create({
          data: {
            userId: id,
            personnelCode: id,
            displayName: name,
            status: 'ACTIVE',
            departmentId,
            positionId: position.id,
            roleAssignments: { create: { roleId: role.id, departmentId } },
          },
        });
        actors.push(await authorization.resolveEmployee({ user: { id } }));
        expect(actors.at(-1)?.employeeId).toBe(employee.id);
      }
    });

    afterAll(async () => {
      await db?.$disconnect();
    });

    async function draft() {
      const version = await documents.createDraft(actors[0], {
        title: 'Test document',
        kind: 'TEST',
        departmentId,
      });
      await db.document.update({
        where: { id: version.documentId },
        data: { accessClass: 'DEPARTMENT' },
      });
      return version;
    }

    async function object() {
      return db.storedObject.create({
        data: {
          objectKey: randomUUID(),
          originalName: 'fixture.docx',
          mediaType: 'application/octet-stream',
          expectedBytes: 4n,
          verifiedBytes: 4n,
          sha256: sha,
          status: 'VERIFIED',
          createdById: actors[0].employeeId,
        },
      });
    }

    it('rejects a foreign-document predecessor and foreign working pointer', async () => {
      const a = await draft();
      const b = await draft();
      await expect(
        db.documentVersion.create({
          data: {
            documentId: a.documentId,
            createdById: actors[0].employeeId,
            revision: 2,
            title: 'Invalid',
            status: 'WITHDRAWN',
            predecessorId: b.id,
          },
        }),
      ).rejects.toThrow();
      await expect(
        db.document.update({
          where: { id: a.documentId },
          data: { workingVersionId: b.id },
        }),
      ).rejects.toThrow();
    });

    it('serializes competing document and template attachments', async () => {
      const version = await draft();
      const stored = await object();
      const template = await db.documentTemplate.create({
        data: {
          code: randomUUID(),
          title: 'Test template',
          kind: 'TEST',
          departmentId,
        },
      });
      const competing = await Promise.allSettled([
        documents.attachFile(actors[0], version.documentId, version.id, {
          objectId: stored.id,
          role: 'MAIN',
          ordinal: 1,
        }),
        templates.createDraft(actors[0], template.id, {
          objectId: stored.id,
          manifestHash: sha,
          fields: [],
        }),
      ]);
      expect(
        competing.filter(({ status }) => status === 'fulfilled'),
      ).toHaveLength(1);
      expect(
        (await db.documentFile.count({ where: { objectId: stored.id } })) +
          (await db.templateVersion.count({ where: { objectId: stored.id } })),
      ).toBe(1);

      const orphan = await object();
      await expect(
        db.storedObject.update({
          where: { id: orphan.id },
          data: { status: 'ATTACHED', ownerKind: 'DOCUMENT_FILE' },
        }),
      ).rejects.toThrow();
    });

    it('keeps the active version during editing and records approval reassignment', async () => {
      const version = await draft();
      const stored = await object();
      await documents.attachFile(actors[0], version.documentId, version.id, {
        objectId: stored.id,
        role: 'MAIN',
        ordinal: 1,
      });
      const approval = await approvals.start(
        actors[0],
        version.documentId,
        version.id,
        [actors[1].employeeId],
      );
      const step = await db.approvalStep.findFirstOrThrow({
        where: { approvalId: approval.id },
      });
      const assignment = await approvals.reassign(
        actors[0],
        approval.id,
        step.id,
        actors[2].employeeId,
        randomUUID(),
        'Duty reassigned',
      );
      expect(assignment.previousAssigneeId).toBe(actors[1].employeeId);
      await expect(
        approvals.decide(
          actors[1],
          approval.id,
          step.id,
          randomUUID(),
          'APPROVED',
        ),
      ).rejects.toThrow();
      await approvals.decide(
        actors[2],
        approval.id,
        step.id,
        randomUUID(),
        'APPROVED',
      );
      await documents.register(actors[0], version.documentId, version.id, {
        series: 'TEST',
        number: randomUUID(),
        date: new Date('2026-12-03T00:00:00Z'),
      });
      const next = await documents.createRevision(
        actors[0],
        version.documentId,
        'Updated',
      );
      expect(
        await db.document.findUnique({ where: { id: version.documentId } }),
      ).toMatchObject({
        status: 'ACTIVE',
        effectiveVersionId: version.id,
        workingVersionId: next.id,
      });
      expect(next.predecessorId).toBe(version.id);
      expect(
        await db.approvalAction.count({ where: { stepId: step.id } }),
      ).toBe(2);
    });

    it('checks grant actors, accepts a task only from its reviewer and links AI to AnalysisTask', async () => {
      const version = await draft();
      await expect(
        db.documentGrant.create({
          data: {
            documentId: version.documentId,
            employeeId: actors[1].employeeId,
            grantedById: randomUUID(),
            action: 'document.read',
          },
        }),
      ).rejects.toThrow();
      const task = await tasks.create(actors[0], {
        title: 'Review evidence',
        sourceVersionId: version.id,
        executorEmployeeId: actors[1].employeeId,
        reviewerEmployeeId: actors[2].employeeId,
      });
      await tasks.transition(actors[1], task.id, 'start');
      await tasks.transition(actors[1], task.id, 'submit');
      await expect(
        tasks.transition(actors[0], task.id, 'accept'),
      ).rejects.toThrow();
      await expect(
        tasks.transition(actors[2], task.id, 'accept'),
      ).resolves.toMatchObject({ status: 'COMPLETED' });

      const payload = {
        schemaVersion: '1',
        provider: 'test',
        model: 'test',
        promptVersion: '1',
        payload: {},
      };
      await expect(
        db.aiResult.create({ data: { ...payload, taskId: task.id } }),
      ).rejects.toThrow();
      const analysis = await db.analysisTask.create({
        data: { track: 'DOCUMENTS', type: 'DOCUMENT' },
      });
      await expect(
        db.aiResult.create({ data: { ...payload, taskId: analysis.id } }),
      ).resolves.toMatchObject({
        taskId: analysis.id,
      });
    });

    it('freezes values and template revision once without publishing a render job', async () => {
      const template = await db.documentTemplate.create({
        data: {
          code: randomUUID(),
          title: 'Test template',
          kind: 'TEST',
          departmentId,
        },
      });
      const stored = await object();
      const version = await templates.createDraft(actors[0], template.id, {
        objectId: stored.id,
        manifestHash: sha,
        fields: [
          {
            key: 'title',
            label: 'Title',
            type: 'string',
            source: 'manual',
            required: true,
            ordinal: 1,
            validationRules: {},
          },
        ],
      });
      await templates.approve(actors[2], template.id, version.id);
      const task = await db.analysisTask.create({
        data: {
          track: 'DOCUMENTS',
          type: 'DOCUMENT',
          kind: 'TEMPLATE_RENDER',
          requesterEmployeeId: actors[0].employeeId,
          templateVersionId: version.id,
        },
      });
      const snapshot = await snapshots.freeze(actors[0], task.id, 0, {
        title: { value: 'Confirmed field', provenance: { kind: 'manual' } },
      });
      expect(snapshot.valuesWithProvenance).toMatchObject({
        templateVersionId: version.id,
        templateSha256: sha,
      });
      await expect(snapshots.getForRetry(actors[0], task.id)).resolves.toEqual(
        snapshot,
      );
      await expect(
        db.templateField.updateMany({
          where: { templateVersionId: version.id },
          data: { label: 'Changed' },
        }),
      ).rejects.toThrow();
      await expect(
        db.storedObject.update({
          where: { id: stored.id },
          data: { sha256: 'b'.repeat(64) },
        }),
      ).rejects.toThrow();
      await expect(
        db.analysisInputVersion.create({
          data: {
            taskId: task.id,
            versionId: (await draft()).id,
            purpose: 'template-field',
          },
        }),
      ).rejects.toThrow();
      await expect(
        db.templateRenderSnapshot.update({
          where: { taskId: task.id },
          data: { schemaVersion: 2 },
        }),
      ).rejects.toThrow();
      await expect(
        db.analysisTask.update({
          where: { id: task.id },
          data: { inputRevision: 1 },
        }),
      ).rejects.toThrow();
      expect(
        await db.outboxEvent.count({ where: { aggregateId: task.id } }),
      ).toBe(0);
    });

    it('checks both relation endpoints and preserves an explicit human confirmation', async () => {
      const source = await draft();
      const target = await draft();
      const relations = new DocumentRelationsService(
        db,
        authorization,
        new AuditService(),
      );
      await db.document.update({
        where: { id: target.documentId },
        data: { accessClass: 'RESTRICTED' },
      });
      await expect(
        relations.propose(actors[1], source.id, target.id, 'REFERENCES'),
      ).rejects.toThrow();
      const relation = await relations.propose(
        actors[0],
        source.id,
        target.id,
        'REFERENCES',
      );
      expect(relation.status).toBe('CANDIDATE');
      await expect(
        relations.transition(actors[0], relation.id, 'CONFIRMED'),
      ).resolves.toMatchObject({ status: 'CONFIRMED' });
      await expect(
        relations.transition(actors[0], relation.id, 'REVOKED'),
      ).resolves.toMatchObject({ status: 'REVOKED' });
    });

    it('stores the AI result with checked evidence and refuses a stale fence', async () => {
      const source = await draft();
      const stored = await object();
      const file = await documents.attachFile(
        actors[0],
        source.documentId,
        source.id,
        {
          objectId: stored.id,
          role: 'MAIN',
          ordinal: 1,
        },
      );
      await approvals.start(actors[0], source.documentId, source.id, [
        actors[1].employeeId,
      ]);
      const extraction = await db.extraction.create({
        data: {
          fileId: file.id,
          pipelineVersion: 'test',
          sourceSha256: sha,
          status: 'SUCCESS',
          chunks: {
            create: {
              ordinal: 1,
              startOffset: 0,
              endOffset: 7,
              text: 'Clause.',
              locator: {},
            },
          },
        },
        include: { chunks: true },
      });
      const service = new AiResultsService(
        db,
        authorization,
        new AuditService(),
      );
      const task = await service.prepare(actors[0], source.id);
      const claim = await db.claimTask(task.id, 'DOCUMENT_ANALYSIS');
      if (!claim.success) throw new Error('Expected typed claim');
      const token = claim.data.fencingToken;
      const input = {
        provider: 'test',
        model: 'test',
        schemaVersion: '1',
        promptVersion: '1',
        payload: {},
        sources: [
          {
            chunkId: extraction.chunks[0].id,
            startOffset: 0,
            endOffset: 7,
            quoteText: 'Clause.',
            purpose: 'summary',
          },
        ],
      };
      await expect(
        service.complete(actors[0], task.id, token + 1, input),
      ).rejects.toThrow('valid lease');
      await expect(
        service.complete(actors[0], task.id, token, {
          ...input,
          sources: [{ ...input.sources[0], quoteText: 'Invented' }],
        }),
      ).rejects.toThrow('pinned document excerpt');
      await expect(
        service.complete(actors[0], task.id, token, input),
      ).resolves.toMatchObject({ taskId: task.id });
      await expect(service.get(actors[0], task.id)).resolves.toMatchObject({
        sources: [expect.objectContaining({ quoteText: 'Clause.' })],
      });
      await expect(service.get(actors[1], task.id)).rejects.toThrow();
    });

    it('recovers legacy submissions while leaving typed jobs off the legacy queue', async () => {
      const old = new Date(Date.now() - 70_000);
      const legacy = await db.analysisTask.create({
        data: { track: 'DOCUMENTS', type: 'DOCUMENT', createdAt: old },
      });
      const typed = await db.analysisTask.create({
        data: {
          track: 'DOCUMENTS',
          type: 'DOCUMENT',
          kind: 'TEMPLATE_RENDER',
          createdAt: old,
        },
      });
      const recovery = new RecoveryService(db);
      await expect(
        recovery.reserveTaskForRecovery(typed.id),
      ).resolves.toBeNull();
      await expect(db.claimTask(typed.id)).resolves.toMatchObject({
        success: false,
      });
      expect(await recovery.reserveTaskForRecovery(legacy.id)).toBeInstanceOf(
        Date,
      );
      await expect(db.claimTask(legacy.id)).resolves.toMatchObject({
        success: true,
      });
    });

    it('links onboarding to an auth account and invalidates employee access on deactivation', async () => {
      const position = await db.position.create({
        data: { code: randomUUID(), title: 'Pilot position' },
      });
      const role = await db.role.create({
        data: {
          code: randomUUID(),
          title: 'People manager',
          permissions: { create: { permissionCode: 'organization.manage' } },
        },
      });
      await db.roleAssignment.create({
        data: { employeeId: actors[0].employeeId, roleId: role.id },
      });
      const id = randomUUID();
      await db.user.create({
        data: { id, email: id + '@example.test', name: 'New employee' },
      });
      const people = new PeopleService(db, authorization, new AuditService());
      const employee = await people.onboard(actors[0], {
        userId: id,
        departmentId,
        positionId: position.id,
        personnelCode: id,
        displayName: 'New employee',
      });
      const assignment = await people.assignRole(actors[0], {
        employeeId: employee.id,
        roleId: role.id,
      });
      await expect(people.revokeRole(actors[0], assignment.id)).resolves.toBe(
        true,
      );
      await expect(
        authorization.resolveEmployee({ user: { id } }),
      ).resolves.toEqual({ userId: id, employeeId: employee.id });
      const approverRole = await db.roleAssignment.findFirstOrThrow({
        where: { employeeId: actors[1].employeeId, departmentId },
      });
      await people.assignRole(actors[0], {
        employeeId: employee.id,
        roleId: approverRole.roleId,
        departmentId,
      });
      const version = await draft();
      await documents.attachFile(actors[0], version.documentId, version.id, {
        objectId: (await object()).id,
        role: 'MAIN',
        ordinal: 1,
      });
      const approval = await approvals.start(
        actors[0],
        version.documentId,
        version.id,
        [employee.id],
      );
      const step = await db.approvalStep.findFirstOrThrow({
        where: { approvalId: approval.id },
      });
      await expect(people.deactivate(actors[0], employee.id)).resolves.toBe(
        true,
      );
      await expect(
        authorization.resolveEmployee({ user: { id } }),
      ).rejects.toThrow('Active employee required');
      await expect(
        approvals.decide(
          { userId: id, employeeId: employee.id },
          approval.id,
          step.id,
          randomUUID(),
          'APPROVED',
        ),
      ).rejects.toThrow();
      await expect(
        approvals.refreshAvailability(actors[0], approval.id),
      ).resolves.toBe('BLOCKED');
      await expect(
        approvals.reassign(
          actors[0],
          approval.id,
          step.id,
          actors[1].employeeId,
          randomUUID(),
          'Employee deactivated',
        ),
      ).resolves.toMatchObject({
        previousAssigneeId: employee.id,
        newAssigneeId: actors[1].employeeId,
      });
      expect(await db.user.findUnique({ where: { id } })).not.toBeNull();
    });
  },
);
