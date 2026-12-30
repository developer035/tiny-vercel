const express = require('express');
const { authenticate } = require('../../middleware/authenticate');
const logsController = require('./logs.controller');

const router = express.Router();

router.get('/logs/:id', authenticate, logsController.getDeploymentLogs);

module.exports = router;
