import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, NotFoundException } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module.js';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { PrismaService } from '@database/prisma.service.js';
import { EmployeeSessionService } from './../src/auth/employee-session.service.js';
import {
  DOCX_MIME,
  PDF_MIME,
  ObjectStorage,
} from '@documents/object-storage.module.js';
import { PdfConversionService } from '@domain/assistant/docx.service.js';
import { DocumentAiProvider } from '@documents/document-ai.provider.js';
import PizZip from 'pizzip';
import { AiAnalysisWorkerModule } from '../../ai-analysis-worker/src/ai-analysis-worker.module.js';
import { RenderDispatcherService } from '../../ai-analysis-worker/src/recovery-scheduler/render-dispatcher.service.js';
import { SchedulerRegistry } from '@nestjs/schedule';
import {
  renderExchange,
  renderQueue,
  renderRoutingKey,
} from '@domain/assistant/render-outbox.js';
import { RabbitmqService } from '@rabbitmq/rabbitmq.service.js';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;
  let startMain: () => Promise<INestApplication<App>>;
  let worker: INestApplication | undefined;
  let rejectPdf: boolean;
  let afterPdfHead: (() => Promise<void>) | undefined;
  let generatedPuts: number;
  const asyncRender = process.env.VITALITY_ASYNC_RENDER_E2E === 'true';

  beforeEach(async () => {
    if (asyncRender) {
      const database = new URL(process.env.DATABASE_URL!);
      const broker = new URL('amqp://' + process.env.RABBITMQ_URL);
      const local = ['localhost', '127.0.0.1', '[::1]'];
      if (
        !process.env.VITALITY_DOMAIN_TEST_DATABASE_URL ||
        !local.includes(database.hostname) ||
        !local.includes(broker.hostname) ||
        !/^\/vitality_domain_test_[a-z0-9]+$/.test(database.pathname) ||
        database.pathname !== broker.pathname
      ) {
        throw new Error(
          'Async render e2e requires an isolated local database and matching RabbitMQ vhost',
        );
      }
    }
    rejectPdf = false;
    afterPdfHead = undefined;
    generatedPuts = 0;
    const objects = new Map<string, { bytes: Buffer; mime: string }>();
    const storage = {
      upload: async (
        prefix: string,
        bytes: Buffer,
        mime: string,
        key = prefix + '/' + randomUUID(),
      ) => {
        if (rejectPdf && mime === PDF_MIME)
          throw Error('Simulated second PUT failure');
        objects.set(key, { bytes, mime });
        if (prefix === 'generated') generatedPuts++;
        return key;
      },
      download: async (key: string) => Readable.from([objects.get(key)!.bytes]),
      head: async (key: string) => {
        const item = objects.get(key);
        if (!item) throw new NotFoundException();
        if (item.mime === PDF_MIME) await afterPdfHead?.();
        return { bytes: item.bytes.length, mime: item.mime };
      },
    };
    async function testingModule(
      module: typeof AppModule | typeof AiAnalysisWorkerModule,
    ) {
      const builder = Test.createTestingModule({ imports: [module] })
        .overrideProvider(ObjectStorage)
        .useValue(storage);
      if (process.env.VITALITY_REAL_PDF !== 'true') {
        builder.overrideProvider(PdfConversionService).useValue({
          convert: async () => Buffer.from('%PDF-1.7 synthetic test'),
          checkAvailable: async () => undefined,
        });
      }
      builder.overrideProvider(DocumentAiProvider).useValue({
        generate: async ({ input }: { input: string }) => {
          const { text, templates } = JSON.parse(input);
          if (text === 'провайдер') throw Error('Unavailable');
          if (text === 'сломанный') return '{';
          if (templates && text === 'найди шаблон')
            return JSON.stringify({
              type: 'proposal',
              message: 'Подходит распоряжение',
              candidates: [
                { id: templates[0].id, reason: 'Совпадает назначение' },
              ],
            });
          if (templates && text === 'неподходящий запрос')
            return JSON.stringify({
              type: 'no_match',
              message: 'Шаблон не найден',
              candidates: [],
            });
          if (text === 'уточни')
            return JSON.stringify({
              type: 'clarification',
              message: 'Что изменить?',
              changes: [],
            });
          return JSON.stringify({
            type: 'proposal',
            message: 'Изменение заголовка',
            changes: [{ key: 'title', op: 'set', value: text, evidence: text }],
          });
        },
      });
      return builder.compile();
    }
    if (asyncRender && process.env.VITALITY_DOMAIN_TEST_DATABASE_URL) {
      worker = (
        await testingModule(AiAnalysisWorkerModule)
      ).createNestApplication();
      await worker.init();
      worker
        .get(SchedulerRegistry)
        .getCronJob('vitality-template-render-dispatch')
        .stop();
      worker
        .get(SchedulerRegistry)
        .getCronJob('vitality-template-render-recovery')
        .stop();
    }
    startMain = async () => {
      const moduleFixture: TestingModule = await testingModule(AppModule);
      const instance =
        moduleFixture.createNestApplication<INestApplication<App>>();
      await instance.init();
      return instance;
    };
    app = await startMain();
  });

  it('rejects a request without a Better Auth session', () => {
    return request(app.getHttpServer()).get('/').expect(401);
  });

  it('keeps the Better Auth session endpoint available', () =>
    request(app.getHttpServer())
      .get('/api/auth/get-session')
      .expect(200)
      .expect('null'));

  it('requires a session to read document analysis', () =>
    request(app.getHttpServer())
      .get('/ai-tasks/documents/00000000-0000-4000-8000-000000000001')
      .expect(401));

  it('requires a session to list templates', () =>
    request(app.getHttpServer()).get('/document-templates').expect(401));

  it('keeps validation of the legacy anonymous upload', () =>
    request(app.getHttpServer())
      .post('/ai-tasks')
      .field('context', 'No file')
      .expect(400));

  it.runIf(Boolean(process.env.VITALITY_DOMAIN_TEST_DATABASE_URL))(
    'resolves a real Better Auth session to the linked employee',
    async () => {
      const url = new URL(process.env.DATABASE_URL!);
      if (
        !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
        !/^\/vitality_domain_test_[a-z0-9]+$/.test(url.pathname)
      ) {
        throw new Error(
          'Authenticated test requires an isolated local database',
        );
      }
      let server = request(app.getHttpServer());
      const id = randomUUID();
      const signup = await server
        .post('/api/auth/sign-up/email')
        .set('Origin', new URL(process.env.BETTER_AUTH_URL!).origin)
        .send({
          name: 'Test employee',
          email: id + '@example.test',
          password: randomUUID(),
        })
        .expect(200);
      const cookie = (signup.headers['set-cookie'] as unknown as string[])
        .map((value) => value.split(';')[0])
        .join('; ');
      const headers = new Headers({ cookie });
      await server.get('/').set('Cookie', cookie).expect(200);
      const employeeSession = app.get(EmployeeSessionService);
      await expect(employeeSession.resolve(headers)).rejects.toThrow(
        'Active employee required',
      );
      const db = app.get(PrismaService);
      const department = await db.department.create({
        data: { code: id, title: 'Test department' },
      });
      const position = await db.position.create({
        data: { code: id, title: 'Test position' },
      });
      const employee = await db.employee.create({
        data: {
          userId: signup.body.user.id,
          displayName: 'Linked employee',
          personnelCode: id,
          departmentId: department.id,
          positionId: position.id,
          status: 'ACTIVE',
        },
      });
      await expect(employeeSession.resolve(headers)).resolves.toEqual({
        userId: signup.body.user.id,
        employeeId: employee.id,
      });
      const path = '/document-templates';
      const templateInput = {
        code: 'test-' + id,
        title: 'Test template',
        kind: 'ORDER',
        departmentId: department.id,
      };
      await server
        .post(path)
        .set('Cookie', cookie)
        .send(templateInput)
        .expect(403);
      const role = await db.role.create({
        data: {
          code: id,
          title: 'Test template manager',
          permissions: {
            create: [
              'template.edit',
              'template.approve',
              'ai.run',
              'document.read',
              'document.edit',
            ].map((permissionCode) => ({ permissionCode })),
          },
        },
      });
      await db.roleAssignment.create({
        data: {
          employeeId: employee.id,
          roleId: role.id,
          departmentId: department.id,
          validFrom: new Date(),
        },
      });
      const template = await server
        .post(path)
        .set('Cookie', cookie)
        .send(templateInput)
        .expect(201);
      const templatePath = path + '/' + template.body.id;
      const zip = new PizZip();
      zip.file(
        '[Content_Types].xml',
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
      );
      zip.file(
        'word/document.xml',
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>{title}</w:t></w:r></w:p></w:body></w:document>',
      );
      zip.file(
        '_rels/.rels',
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
      );
      const upload = await server
        .post(templatePath + '/versions')
        .set('Cookie', cookie)
        .field(
          'manifest',
          JSON.stringify({
            sourceType: 'EMPTY_TEMPLATE',
            fields: [
              { key: 'title', label: 'Title', required: true, type: 'STRING' },
            ],
          }),
        )
        .attach('document', zip.generate({ type: 'nodebuffer' }), {
          filename: 'template.docx',
          contentType: DOCX_MIME,
        })
        .expect(201);
      expect(upload.body.status).toBe('DRAFT');
      expect(upload.body).not.toHaveProperty('objectId');
      const versionPath = templatePath + '/versions/' + upload.body.id;
      await server.get(versionPath + '/source').expect(401);
      await server
        .get(versionPath + '/source')
        .set('Cookie', cookie)
        .expect(200)
        .expect('Cache-Control', 'private, no-store');
      await server
        .post(versionPath + '/approve')
        .set('Cookie', cookie)
        .expect(409);
      await server
        .post(versionPath + '/submit')
        .set('Cookie', cookie)
        .expect(201);
      const approved = await server
        .post(versionPath + '/approve')
        .set('Cookie', cookie)
        .expect(201);
      expect(approved.body.status).toBe('APPROVED');
      const list = await server.get(path).set('Cookie', cookie).expect(200);
      if (worker && process.env.VITALITY_CORPUS_LIBRARY) {
        const folder = process.env.VITALITY_CORPUS_LIBRARY;
        const { candidates } = JSON.parse(
          await readFile(join(folder, 'report.json'), 'utf8'),
        );
        for (const candidate of candidates) {
          const card = await server
            .post(path)
            .set('Cookie', cookie)
            .send({
              code: candidate.key,
              title: candidate.title,
              kind: candidate.kind,
              departmentId: department.id,
            })
            .expect(201);
          const version = async () =>
            server
              .post(path + '/' + card.body.id + '/versions')
              .set('Cookie', cookie)
              .field(
                'manifest',
                await readFile(
                  join(folder, candidate.key, 'manifest.json'),
                  'utf8',
                ),
              )
              .attach(
                'document',
                await readFile(join(folder, candidate.key, 'candidate.docx')),
                { filename: 'candidate.docx', contentType: DOCX_MIME },
              )
              .expect(201);
          const imported = await version();
          expect((await version()).body.id).toBe(imported.body.id);
          await server
            .get(path + '/' + card.body.id + '/generation-fields')
            .set('Cookie', cookie)
            .expect(404);
          const catalog = await server
            .get(path + '/candidates')
            .set('Cookie', cookie)
            .expect(200);
          expect(catalog.body.items).toContainEqual(
            expect.objectContaining({
              id: imported.body.id,
              status: 'CANDIDATE',
              provenance: expect.objectContaining({
                exampleCount: candidate.exampleCount,
              }),
            }),
          );
        }
      }
      expect(list.body.items).toContainEqual(
        expect.objectContaining({ id: template.body.id }),
      );
      const suggestions = await server
        .post(path + '/suggest')
        .set('Cookie', cookie)
        .send({ text: 'найди шаблон' })
        .expect(201);
      expect(suggestions.body).toMatchObject({
        type: 'proposal',
        candidates: [{ id: template.body.id }],
      });
      await server
        .post(path + '/suggest')
        .set('Cookie', cookie)
        .send({ text: 'неподходящий запрос' })
        .expect(201)
        .expect((res) => expect(res.body.type).toBe('no_match'));
      const filtered = await server
        .get(path)
        .query({ kind: 'NOT_THE_TEMPLATE_KIND' })
        .set('Cookie', cookie)
        .expect(200);
      expect(filtered.body.items).toEqual([]);
      const preview = await server
        .post(templatePath + '/creation-preview')
        .set('Cookie', cookie)
        .send({ templateVersionId: upload.body.id, values: {} })
        .expect(201);
      expect(preview.body).toMatchObject({
        type: 'clarification',
        validation: { issues: [{ path: ['title'] }] },
      });
      await server
        .post(templatePath + '/creation-preview')
        .set('Cookie', cookie)
        .send({ templateVersionId: upload.body.id, values: { title: 'Парк' } })
        .expect(201)
        .expect({
          type: 'ready_for_confirmation',
          templateVersionId: upload.body.id,
        });
      await server
        .get(versionPath + '/fields')
        .set('Cookie', cookie)
        .expect(200);
      const fields = await server
        .get(templatePath + '/generation-fields')
        .set('Cookie', cookie)
        .expect(200);
      expect(fields.body.requiredFields).toHaveLength(1);
      const generation = '/draft-generations/templates/' + template.body.id;
      const command = {
        requestKey: randomUUID(),
        templateVersionId: upload.body.id,
        values: { title: 'Парк' },
      };
      await server.post(generation).send(command).expect(401);
      await server
        .post(generation)
        .set('Cookie', cookie)
        .send({ ...command, values: {} })
        .expect(400);
      expect(
        await db.analysisTask.count({
          where: {
            requesterEmployeeId: employee.id,
            requestKey: command.requestKey,
          },
        }),
      ).toBe(0);

      rejectPdf = true;
      const expectedCode = worker ? 202 : 200;
      const failed = await server
        .post(generation)
        .set('Cookie', cookie)
        .send(command)
        .expect(expectedCode);
      expect(failed.body).toMatchObject({
        status: worker ? 'QUEUED' : 'FAILED',
        error: worker ? null : 'STORAGE_WRITE_FAILED',
        document: null,
      });
      const persisted = await db.analysisTask.findUniqueOrThrow({
        where: { id: failed.body.generationId },
        include: { renderSnapshot: true },
      });
      if (worker) {
        await request(worker.getHttpServer()).get('/ready/render').expect(200);
        const dispatch = worker.get(RenderDispatcherService);
        const rabbit = worker.get(RabbitmqService);
        const channel = rabbit.getChannelOrThrow();
        const eventFilter = {
          aggregateId: persisted.id,
          eventType: 'TEMPLATE_RENDER_REQUESTED',
        };
        expect(await db.outboxEvent.count({ where: eventFilter })).toBe(1);
        expect(persisted.renderSnapshot).not.toBeNull();
        const claims = await Promise.all(
          [0, 1].map(() => db.claimTask(persisted.id, 'TEMPLATE_RENDER', 1)),
        );
        expect(claims.filter((result) => result.success)).toHaveLength(1);
        const lost = claims.find((result) => result.success)!;
        expect(lost.success).toBe(true);
        const statusPath = '/draft-generations/' + persisted.id;
        const processing = await server
          .get(statusPath)
          .set('Cookie', cookie)
          .expect(200);
        expect(processing.body).toMatchObject({
          status: 'PROCESSING',
          startedAt: expect.any(String),
        });
        await db.analysisTask.update({
          where: { id: persisted.id },
          data: { leaseExpiresAt: new Date(0) },
        });
        expect(await db.renewLease(persisted.id, lost.data!.fencingToken)).toBe(
          false,
        );
        await dispatch.recover();
        expect(await db.outboxEvent.count({ where: eventFilter })).toBe(2);
        expect(
          (await db.claimTask(persisted.id, 'TEMPLATE_RENDER', 1)).success,
        ).toBe(false);
        await rabbit.closeConfirmChannel();
        expect(await dispatch.dispatchNext()).toBe(false);
        await rabbit.createConfirmChannel();
        await channel.unbindQueue(
          renderQueue,
          renderExchange,
          renderRoutingKey,
        );
        expect(await dispatch.dispatchNext()).toBe(false);
        expect(
          await db.outboxEvent.count({
            where: { ...eventFilter, publishedAt: null, publishAttempts: 1 },
          }),
        ).toBe(2);
        await channel.bindQueue(renderQueue, renderExchange, renderRoutingKey);
        await db.outboxEvent.updateMany({
          where: { ...eventFilter, publishedAt: null },
          data: { availableAt: new Date(0) },
        });
        expect(
          await Promise.all([dispatch.dispatchNext(), dispatch.dispatchNext()]),
        ).toEqual([true, true]);
        await expect
          .poll(
            () => db.analysisTask.findUnique({ where: { id: persisted.id } }),
            { timeout: 35000 },
          )
          .toMatchObject({
            status: 'CREATED',
            dispatchGeneration: 3,
            input: {
              uploads: [{ keys: [expect.any(String), expect.any(String)] }],
            },
          });
        await db.analysisTask.update({
          where: { id: persisted.id },
          data: { nextRunAt: null },
        });
        await db.outboxEvent.updateMany({
          where: { ...eventFilter, publishedAt: null },
          data: { availableAt: new Date(0) },
        });
      } else {
        expect(persisted.input).toMatchObject({
          uploads: [{ keys: [expect.any(String), expect.any(String)] }],
        });
      }
      await expect(
        db.templateRenderSnapshot.update({
          where: { taskId: persisted.id },
          data: { snapshotSha256: 'a'.repeat(64) },
        }),
      ).rejects.toThrow();

      rejectPdf = false;
      const attempts = await Promise.all(
        [0, 1].map(() =>
          server
            .post(generation)
            .set('Cookie', cookie)
            .send(command)
            .expect(expectedCode),
        ),
      );
      if (worker) {
        const dispatch = worker.get(RenderDispatcherService);
        expect(await dispatch.dispatchNext()).toBe(true);
        const event = await db.outboxEvent.findUniqueOrThrow({
          where: { dedupKey: 'template-render:' + persisted.id + ':3' },
        });
        // Simulate confirm succeeded but the dispatcher stopped before recording it.
        await db.outboxEvent.update({
          where: { id: event.id },
          data: { publishedAt: null },
        });
        expect(await dispatch.dispatchNext()).toBe(true);
        await expect
          .poll(
            () => db.analysisTask.findUnique({ where: { id: persisted.id } }),
            { timeout: 35000 },
          )
          .toMatchObject({ status: 'SUCCESS', attemptCount: 3 });
      }
      const done = worker
        ? await server
            .get('/draft-generations/' + persisted.id)
            .set('Cookie', cookie)
            .expect(200)
        : attempts.find((response) => response.body.status === 'SUCCESS')!;
      expect(attempts.map((response) => response.body.generationId)).toEqual([
        persisted.id,
        persisted.id,
      ]);
      expect(done.body).toMatchObject({
        generationId: persisted.id,
        status: worker ? 'COMPLETED' : 'SUCCESS',
        document: { status: 'AWAITING_EMPLOYEE_REVIEW', revision: 1 },
      });
      const saved = await db.analysisTask.findUniqueOrThrow({
        where: { id: persisted.id },
        include: {
          renderSnapshot: true,
          structuredResult: {
            include: {
              producedVersion: {
                include: { files: { include: { object: true } } },
              },
            },
          },
        },
      });
      expect(saved.renderSnapshot).toEqual(persisted.renderSnapshot);
      expect(saved.attemptCount).toBe(worker ? 3 : 2);
      expect(
        saved.structuredResult?.producedVersion?.files.map(
          (file) => file.object.status,
        ),
      ).toEqual(['ATTACHED', 'ATTACHED']);
      const replay = await server
        .post(generation)
        .set('Cookie', cookie)
        .send(command)
        .expect(expectedCode);
      expect(replay.body).toEqual(done.body);
      await server
        .post(generation)
        .set('Cookie', cookie)
        .send({ ...command, values: { title: 'Другой парк' } })
        .expect(409);
      const status = '/draft-generations/' + persisted.id;
      await server.get(status).set('Cookie', cookie).expect(200);
      await server.get(status + '/files/docx').expect(401);
      await server
        .get(status + '/files/docx')
        .set('Cookie', cookie)
        .expect(200)
        .expect('Content-Type', DOCX_MIME);
      await server
        .get(status + '/files/pdf')
        .set('Cookie', cookie)
        .expect(200)
        .expect('Content-Type', PDF_MIME);

      const other = await server
        .post('/api/auth/sign-up/email')
        .set('Origin', new URL(process.env.BETTER_AUTH_URL!).origin)
        .send({
          name: 'Other employee',
          email: randomUUID() + '@example.test',
          password: randomUUID(),
        })
        .expect(200);
      const otherCookie = (other.headers['set-cookie'] as unknown as string[])
        .map((value) => value.split(';')[0])
        .join('; ');
      const otherDepartment = await db.department.create({
        data: { code: randomUUID(), title: 'Other department' },
      });
      const otherEmployee = await db.employee.create({
        data: {
          userId: other.body.user.id,
          displayName: 'Other employee',
          personnelCode: randomUUID(),
          departmentId: otherDepartment.id,
          positionId: position.id,
          status: 'ACTIVE',
        },
      });
      await db.roleAssignment.create({
        data: {
          employeeId: otherEmployee.id,
          roleId: role.id,
          departmentId: otherDepartment.id,
        },
      });
      await server
        .get(status + '/files/pdf')
        .set('Cookie', otherCookie)
        .expect(404);
      if (worker) {
        const dispatch = worker.get(RenderDispatcherService);
        const documentPath = '/documents/' + done.body.document.id;
        const open = await server
          .get(documentPath)
          .set('Cookie', cookie)
          .expect(200);
        expect(open.body).toMatchObject({
          editable: true,
          workingVersionId: done.body.document.versionId,
        });
        await server
          .post(documentPath + '/edit-dialogs')
          .set('Cookie', otherCookie)
          .expect(404);
        await server
          .post(documentPath + '/edit-dialogs')
          .set('Cookie', cookie)
          .send({ employeeId: otherEmployee.id })
          .expect(400);
        const dialog = await server
          .post(documentPath + '/edit-dialogs')
          .set('Cookie', cookie)
          .expect(201);
        const dialogPath = '/document-edit-dialogs/' + dialog.body.id;
        const sendEdit = (text: string, requestKey = randomUUID()) =>
          server
            .post(dialogPath + '/messages')
            .set('Cookie', cookie)
            .send({ text, requestKey })
            .expect(201);
        for (const [input, type, code] of [
          ['уточни', 'clarification', undefined],
          ['сломанный', 'failed', 'INVALID_MODEL_REPLY'],
          ['провайдер', 'failed', 'PROVIDER_UNAVAILABLE'],
        ]) {
          const message = await sendEdit(input!);
          expect(message.body.response.type).toBe(type);
          if (code) expect(message.body.response.code).toBe(code);
        }
        const rejected = await sendEdit('Отклонённый текст');
        await server
          .post(dialogPath + '/messages/' + rejected.body.id + '/reject')
          .set('Cookie', cookie)
          .expect(200);
        await server
          .post(dialogPath + '/messages/' + rejected.body.id + '/confirm')
          .set('Cookie', cookie)
          .expect(409);
        const editKey = randomUUID();
        const edit = await sendEdit('Городской парк', editKey);
        const competing = await sendEdit('Другой заголовок');
        expect(edit.body.response.changes).toEqual([
          { key: 'title', before: 'Парк', after: 'Городской парк' },
        ]);
        expect((await sendEdit('Городской парк', editKey)).body).toEqual(
          edit.body,
        );
        expect(
          await db.documentVersion.count({
            where: { documentId: done.body.document.id },
          }),
        ).toBe(1);
        await app.close();
        app = await startMain();
        server = request(app.getHttpServer());
        const reopened = await server
          .get(dialogPath)
          .set('Cookie', cookie)
          .expect(200);
        expect(reopened.body.messages).toContainEqual(edit.body);
        const currentDb = app.get(PrismaService);
        const decision = dialogPath + '/messages/' + edit.body.id + '/confirm';
        const confirmed = await server
          .post(decision)
          .set('Cookie', cookie)
          .expect(202);
        expect(
          (await server.post(decision).set('Cookie', cookie).expect(202)).body,
        ).toEqual(confirmed.body);
        const conflicting =
          dialogPath + '/messages/' + competing.body.id + '/confirm';
        await server.post(conflicting).set('Cookie', cookie).expect(409);
        const editTask = confirmed.body.generationId;
        rejectPdf = true;
        expect(await dispatch.dispatchNext()).toBe(true);
        await expect
          .poll(
            () =>
              currentDb.analysisTask.findUnique({ where: { id: editTask } }),
            { timeout: 35000 },
          )
          .toMatchObject({ status: 'CREATED', dispatchGeneration: 2 });
        expect(
          (
            await currentDb.document.findUniqueOrThrow({
              where: { id: done.body.document.id },
            })
          ).workingVersionId,
        ).toBe(done.body.document.versionId);
        rejectPdf = false;
        await currentDb.analysisTask.update({
          where: { id: editTask },
          data: { nextRunAt: null },
        });
        const retryEvent = 'template-render:' + editTask + ':2';
        await currentDb.outboxEvent.update({
          where: { dedupKey: retryEvent },
          data: { availableAt: new Date(0) },
        });
        expect(await dispatch.dispatchNext()).toBe(true);
        await currentDb.outboxEvent.update({
          where: { dedupKey: retryEvent },
          data: { publishedAt: null },
        });
        expect(await dispatch.dispatchNext()).toBe(true);
        await expect
          .poll(
            () =>
              currentDb.analysisTask.findUnique({ where: { id: editTask } }),
            { timeout: 35000 },
          )
          .toMatchObject({ status: 'SUCCESS', attemptCount: 2 });
        await server.post(conflicting).set('Cookie', cookie).expect(409);
        const changed = await server
          .get(documentPath)
          .set('Cookie', cookie)
          .expect(200);
        expect(changed.body.versions).toMatchObject([
          {
            revision: 2,
            predecessorId: done.body.document.versionId,
            status: 'DRAFT',
          },
          { revision: 1, status: 'WITHDRAWN' },
        ]);
        await server
          .get(
            documentPath +
              '/compare/' +
              done.body.document.versionId +
              '/' +
              changed.body.workingVersionId,
          )
          .set('Cookie', cookie)
          .expect(200)
          .expect((res) =>
            expect(res.body.changes).toEqual(edit.body.response.changes),
          );
        await server
          .get(status + '/files/docx')
          .set('Cookie', cookie)
          .expect(200);
        await server
          .get('/draft-generations/' + editTask + '/files/pdf')
          .set('Cookie', cookie)
          .expect(200);
        expect(
          await currentDb.templateRenderSnapshot.findUnique({
            where: { taskId: persisted.id },
          }),
        ).toEqual(saved.renderSnapshot);
        const previousMode = process.env.DOCUMENT_RENDER_ASYNC;
        const reply = await server
          .post(generation)
          .set('Cookie', cookie)
          .send({ ...command, requestKey: randomUUID() })
          .expect(202);
        const id = reply.body.generationId;
        const queuedTask = await currentDb.analysisTask.findUniqueOrThrow({
          where: { id },
        });
        process.env.DOCUMENT_RENDER_ASYNC = 'false';
        try {
          const pending = await server
            .post(generation)
            .set('Cookie', cookie)
            .send({ ...command, requestKey: queuedTask.requestKey })
            .expect(200);
          expect(pending.body).toMatchObject({
            generationId: id,
            status: 'QUEUED',
          });
          const putsBefore = generatedPuts;
          afterPdfHead = async () => {
            afterPdfHead = undefined;
            await currentDb.analysisTask.update({
              where: { id },
              data: { leaseExpiresAt: new Date(0) },
            });
          };
          expect(await dispatch.dispatchNext()).toBe(true);
          await expect
            .poll(() => currentDb.analysisTask.findUnique({ where: { id } }), {
              timeout: 35000,
            })
            .toMatchObject({
              status: 'PROCESSING',
              leaseExpiresAt: new Date(0),
              attemptCount: 1,
            });
          await expect
            .poll(
              async () => {
                await dispatch.recover();
                return currentDb.analysisTask.findUnique({ where: { id } });
              },
              { timeout: 5000 },
            )
            .toMatchObject({ status: 'CREATED', dispatchGeneration: 2 });
          expect(await dispatch.dispatchNext()).toBe(true);
          await expect
            .poll(() => currentDb.analysisTask.findUnique({ where: { id } }), {
              timeout: 35000,
            })
            .toMatchObject({ status: 'SUCCESS', attemptCount: 2 });
          expect(generatedPuts - putsBefore).toBe(2);
        } finally {
          if (previousMode === undefined)
            delete process.env.DOCUMENT_RENDER_ASYNC;
          else process.env.DOCUMENT_RENDER_ASYNC = previousMode;
        }
      }
      await server
        .post(versionPath + '/archive')
        .set('Cookie', cookie)
        .expect(201);
      const archived = await server.get(path).set('Cookie', cookie).expect(200);
      expect(archived.body.items).not.toContainEqual(
        expect.objectContaining({ id: template.body.id }),
      );
      await app.get(PrismaService).roleAssignment.updateMany({
        where: { employeeId: employee.id, roleId: role.id },
        data: { revokedAt: new Date() },
      });
      await server
        .get(status + '/files/pdf')
        .set('Cookie', cookie)
        .expect(404);
    },
    150000,
  );

  afterEach(async () => {
    if (worker) {
      await worker.close();
      worker = undefined;
    }
    await app.close();
  });
});
