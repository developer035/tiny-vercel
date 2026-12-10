const express = require('express');
const { authenticate } = require('../../middleware/authenticate');
const deploymentsController = require('./deployments.controller');

const router = express.Router();

router.post('/deploy', authenticate, deploymentsController.triggerDeployment);
router.get('/deployment/:id', authenticate, deploymentsController.getDeployment);

module.exports = router;
