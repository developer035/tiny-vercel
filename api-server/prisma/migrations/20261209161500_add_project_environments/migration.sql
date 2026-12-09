-- CreateEnum
CREATE TYPE "environment_type" AS ENUM ('PRODUCTION', 'PREVIEW', 'DEPLOYMENT');

-- CreateTable
CREATE TABLE "project_environments" (
    "project_id" TEXT NOT NULL,
    "environment_type" "environment_type" NOT NULL,
    "variables" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "project_environments_pkey" PRIMARY KEY ("project_id","environment_type")
);

-- AddForeignKey
ALTER TABLE "project_environments" ADD CONSTRAINT "project_environments_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
