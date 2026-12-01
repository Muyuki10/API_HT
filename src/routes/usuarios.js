
const express = require('express');
const router = express.Router();

const controllerUsuarios = require('../controller/controller_usuarios');
const autenticar = require('../middleware/autenticar');


// PERFIL DO USUÁRIO


router.get('/perfil/:id', autenticar, controllerUsuarios.buscarPerfil);

router.put('/perfil/:id', autenticar, controllerUsuarios.atualizarPerfil);


// FICHA MÉDICA / DADOS DE SAÚDE


router.get('/saude/:usuario_id', autenticar, controllerUsuarios.buscarDadosSaude);

router.post('/saude/:usuario_id', autenticar, controllerUsuarios.salvarDadosSaude);


// GESTÃO DE DEPENDENTES


router.get('/dependentes/:responsavel_id', autenticar, controllerUsuarios.listarDependentes);

router.post('/dependentes/vincular', autenticar, controllerUsuarios.vincularDependente);

router.delete('/dependentes/:vinculo_id', autenticar, controllerUsuarios.desvincularDependente);


// HISTÓRICO DE DOSES


router.get('/historico/:usuario_id', autenticar, controllerUsuarios.buscarHistoricoDoses);




router.patch(
  '/dependentes/:vinculo_id/apelido',
  autenticar,
  controllerUsuarios.atualizarApelidoDependente
);

module.exports = router;
