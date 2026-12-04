import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  Prisma,
  StoredObjectOwnerKind,
  StoredObjectStatus,
} from '@database/generated/prisma/client.js';

/** Used inside the same transaction that inserts the owning row. */
@Injectable()
export class StoredObjectsService {
  async claimVerified(
    tx: Prisma.TransactionClient,
    id: string,
    ownerKind: StoredObjectOwnerKind,
    uploaderId: string,
  ) {
    const [object] = await tx.$queryRaw<
      {
        status: StoredObjectStatus;
        ownerKind: StoredObjectOwnerKind | null;
        createdById: string | null;
      }[]
    >`
      SELECT "status", "ownerKind", "createdById" FROM "StoredObject" WHERE "id" = ${id}::uuid FOR UPDATE
    `;
    if (!object || object.createdById !== uploaderId)
      throw new NotFoundException('Stored object not found');
    if (object.status !== 'VERIFIED' || object.ownerKind !== null) {
      throw new ConflictException('Stored object is not available');
    }
    const documentFile = await tx.documentFile.findUnique({
      where: { objectId: id },
      select: { id: true },
    });
    const templateVersion = await tx.templateVersion.findUnique({
      where: { objectId: id },
      select: { id: true },
    });
    if (documentFile || templateVersion)
      throw new ConflictException('Stored object is already attached');

    await tx.storedObject.update({
      where: { id },
      data: { status: 'ATTACHED', ownerKind },
    });
  }
}
