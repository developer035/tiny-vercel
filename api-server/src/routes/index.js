const express = require('express');
const projectsRoutes = require('../modules/projects/projects.routes');
const deploymentsRoutes = require('../modules/deployments/deployments.routes');
const logsRoutes = require('../modules/logs/logs.routes');

const router = express.Router();

router.get('/', (req, res) => {
    res.json({
        message: 'Tiny Vercel API is running',
    });
});

router.use(projectsRoutes);
router.use(deploymentsRoutes);
router.use(logsRoutes);

module.exports = router;
