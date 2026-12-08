-- CreateEnum
CREATE TYPE "DeploymentTrigger" AS ENUM ('MANUAL', 'WEBHOOK_PUSH', 'RETRY');

-- DropForeignKey
ALTER TABLE "Deployment" DROP CONSTRAINT "Deployment_project_id_fkey";

-- AlterTable
ALTER TABLE "Deployment" ADD COLUMN     "branch" TEXT,
ADD COLUMN     "commit_author" TEXT,
ADD COLUMN     "commit_message" TEXT,
ADD COLUMN     "commit_sha" TEXT,
ADD COLUMN     "trigger" "DeploymentTrigger" NOT NULL DEFAULT 'MANUAL';

-- AlterTable
ALTER TABLE "Project" DROP COLUMN "git_url",
ADD COLUMN     "auto_deploy" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "production_branch" TEXT,
ADD COLUMN     "repository_id" TEXT NOT NULL,
ALTER COLUMN "owner_id" SET NOT NULL;

-- CreateTable
CREATE TABLE "installations" (
    "id" TEXT NOT NULL,
    "installation_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "installations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "repositories" (
    "id" TEXT NOT NULL,
    "repo_id" TEXT NOT NULL,
    "installation_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "latest_commit_sha" TEXT,
    "pushed_at" TIMESTAMP(3),
    "is_deployed" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "repositories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "installations_installation_id_key" ON "installations"("installation_id");

-- CreateIndex
CREATE INDEX "installations_user_id_idx" ON "installations"("user_id");

-- CreateIndex
CREATE INDEX "repositories_user_id_is_active_idx" ON "repositories"("user_id", "is_active");

-- CreateIndex
CREATE INDEX "repositories_installation_id_idx" ON "repositories"("installation_id");

-- CreateIndex
CREATE UNIQUE INDEX "repositories_user_id_repo_id_key" ON "repositories"("user_id", "repo_id");

-- CreateIndex
CREATE INDEX "Deployment_project_id_createdAt_idx" ON "Deployment"("project_id", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Project_subdomain_key" ON "Project"("subdomain");

-- CreateIndex
CREATE INDEX "Project_repository_id_idx" ON "Project"("repository_id");

-- CreateIndex
CREATE UNIQUE INDEX "Project_owner_id_name_key" ON "Project"("owner_id", "name");

-- AddForeignKey
ALTER TABLE "repositories" ADD CONSTRAINT "repositories_installation_id_fkey" FOREIGN KEY ("installation_id") REFERENCES "installations"("installation_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_repository_id_fkey" FOREIGN KEY ("repository_id") REFERENCES "repositories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deployment" ADD CONSTRAINT "Deployment_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
