const express = require('express');
const { authenticate } = require('../../middleware/authenticate');
const environmentsController = require('./environments.controller');

const router = express.Router();

router.get('/project/:id/environments', authenticate, environmentsController.getProjectEnvironments);
router.put(
    '/project/:id/environments/:environmentType',
    authenticate,
    environmentsController.updateProjectEnvironment
);

module.exports = router;
