import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "plans" ADD COLUMN "coach" jsonb;
  ALTER TABLE "users" ADD COLUMN "consent_ai_version" varchar;
  ALTER TABLE "users" ADD COLUMN "consent_ai_at" timestamp(3) with time zone;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "plans" DROP COLUMN "coach";
  ALTER TABLE "users" DROP COLUMN "consent_ai_version";
  ALTER TABLE "users" DROP COLUMN "consent_ai_at";`)
}
