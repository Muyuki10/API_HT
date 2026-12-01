
const express = require('express');
const router = express.Router();

const controllerConvites = require('../controller/controller_convites');
const autenticar = require('../middleware/autenticar');

router.post('/gerar', autenticar, controllerConvites.gerar);
router.post('/utilizar', autenticar, controllerConvites.utilizar);

module.exports = router;
