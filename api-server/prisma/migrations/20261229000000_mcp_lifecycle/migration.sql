-- AlterEnum
ALTER TYPE "DeploymentStatus" ADD VALUE 'CANCELLED';

-- AlterEnum
ALTER TYPE "DeploymentTrigger" ADD VALUE 'MCP';

-- AlterTable
ALTER TABLE "Deployment" ADD COLUMN "execution_name" TEXT;
