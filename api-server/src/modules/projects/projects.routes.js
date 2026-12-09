const express = require('express');
const { authenticate } = require('../../middleware/authenticate');
const projectsController = require('./projects.controller');

const router = express.Router();

router.get('/projects', authenticate, projectsController.listProjects);
router.get('/projects/availability', authenticate, projectsController.checkAvailability);
router.get('/project/:id', authenticate, projectsController.getProject);
router.get('/slug/generate', projectsController.generateSubdomain);
router.post('/project', authenticate, projectsController.createProject);

module.exports = router;
