const express = require('express');
const { authenticate } = require('../../middleware/authenticate');
const logsController = require('./logs.controller');

const router = express.Router();

router.get('/project/:slug/logs', logsController.getRecentProjectLogs);
router.get('/logs/:id', authenticate, logsController.getDeploymentLogs);

module.exports = router;
