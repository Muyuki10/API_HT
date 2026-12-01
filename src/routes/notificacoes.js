
const express = require('express');
const router = express.Router();

const controllerNotificacoes = require('../controller/controller_notificacoes');
const autenticar = require('../middleware/autenticar');

// Todas as rotas exigem autenticação.
router.use(autenticar);

// Criar notificação (o controller bloqueia a criação por esta rota).
router.post('/', controllerNotificacoes.criar);

// Listar notificações de um usuário autorizado.
router.get(
  '/usuario/:usuario_id',
  controllerNotificacoes.listarPorUsuario
);

// Marcar notificação como lida.
router.patch(
  '/:id/lida',
  controllerNotificacoes.marcarComoLida
);

// Registrar token push do usuário autenticado.
router.post(
  '/token-push',
  controllerNotificacoes.registrarTokenPush
);

// Consultar ocorrências das notificações.
router.get(
  '/ocorrencias/usuario/:usuario_id',
  controllerNotificacoes.listarOcorrenciasPorUsuario
);

// Apagar histórico somente do próprio usuário.
router.delete(
  '/historico/usuario/:usuario_id',
  controllerNotificacoes.apagarHistorico
);

module.exports = router;
