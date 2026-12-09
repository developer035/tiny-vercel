-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "build_command" TEXT,
ADD COLUMN     "framework" TEXT,
ADD COLUMN     "install_command" TEXT,
ADD COLUMN     "node_version" TEXT,
ADD COLUMN     "output_directory" TEXT,
ADD COLUMN     "root_directory" TEXT NOT NULL DEFAULT '/';
