const express = require('express')
const controller = require('../controller/controller_auth')
const autenticar = require('../middleware/autenticar');
const Router = express.Router()

Router.post('/cadastrar_01', (req,res) => {
    controller.cadastro_inicial(req,res)
})

Router.put('/cadastrar_02', (req,res) => {
    controller.cadastro_final(req,res)
})

Router.post('/cadastrar_responsavel', (req,res) => {
    controller.cadastro_responsavel(req,res)
})

Router.post('/login', (req,res) => {
    controller.login(req,res)
})

Router.get('/me', autenticar, (req, res) => {
  return res.status(200).json({
    sucesso: true,
    usuario: req.usuario
  });
});

module.exports = Router