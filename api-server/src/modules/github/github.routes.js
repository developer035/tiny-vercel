const express = require('express');
const { authenticate } = require('../../middleware/authenticate');
const githubController = require('./github.controller');

const router = express.Router();

router.use(authenticate);

router.get('/installations', githubController.getInstallations);
router.post('/installations/callback', githubController.handleInstallationCallback);
router.get('/repositories', githubController.listRepositories);
router.post('/repositories/refresh', githubController.refreshRepositories);
router.get('/repositories/:repoId/branches', githubController.listBranches);
router.get('/repositories/:repoId/tree', githubController.getRepositoryTree);
router.get('/repositories/:repoId/package-json', githubController.detectPackageJson);
router.get('/repositories/:repoId/build-settings', githubController.detectBuildSettings);

module.exports = router;
