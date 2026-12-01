
const express = require('express');
const router = express.Router();

const controllerMedicamentos = require('../controller/controller_medicamentos');
const autenticar = require('../middleware/autenticar');


// ROTAS DE MEDICAMENTOS


// Cadastrar medicamento
router.post(
  '/cadastrar',
  autenticar,
  controllerMedicamentos.cadastrarMedicamento
);

// Listar medicamentos de um dispenser
router.get(
  '/dispenser/:dispenser_id',
  autenticar,
  controllerMedicamentos.listarPorDispenser
);

// atualizar medicamento
router.put(
  '/:id',
  autenticar,
  controllerMedicamentos.atualizarMedicamento
);

// adicionar unidades ao estoque
router.post(
  '/:id/estoque',
  autenticar,
  controllerMedicamentos.adicionarEstoque
);

// excluir medicamento
router.delete(
  '/:id',
  autenticar,
  controllerMedicamentos.deletarMedicamento
);


// ROTAS DE AGENDAMENTOS


// cadastrar horário
router.post(
  '/agendamento/cadastrar',
  autenticar,
  controllerMedicamentos.cadastrarAgendamento
);

// listar horários de um medicamento
router.get(
  '/agendamento/medicamento/:medicamento_id',
  autenticar,
  controllerMedicamentos.listarAgendamentos
);

// atualizar ou ativar/desativar horário
router.put(
  '/agendamento/:id',
  autenticar,
  controllerMedicamentos.atualizarAgendamento
);

// excluir horário
router.delete(
  '/agendamento/:id',
  autenticar,
  controllerMedicamentos.deletarAgendamento
);

module.exports = router;
