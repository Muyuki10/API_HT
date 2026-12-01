const express = require('express');
const router = express.Router();

const controllerDispenser = require('../controller/controller_dispenser');
const autenticar = require('../middleware/autenticar');


// ROTAS DO APLICATIVO (USUÁRIO / RESPONSÁVEL)


// 1. vincular/cadastrar um dispenser via QR Code
router.post('/cadastrar', autenticar, controllerDispenser.cadastrar);

// 2. listar dispensers associados a um usuário
router.get('/usuario/:usuario_id', autenticar, controllerDispenser.listarPorUsuario);

// 3. atualizar dados do dispenser
router.put('/:id', autenticar, controllerDispenser.atualizar);

// 4. remover vínculo de um dispenser
router.delete('/:id', autenticar, controllerDispenser.deletar);


// ROTAS DO DISPOSITIVO (HARDWARE ESP32)
// Mantidas sem JWT para compatibilidade com o firmware.
// Precisam de validação própria do dispositivo.


// 5. ping de status do ESP32
router.post('/esp32/ping', controllerDispenser.pingESP32);

// 6. consultar agendamentos do dispenser
router.get(
  '/esp32/agendamentos/:codigo_qr',
  controllerDispenser.consultarAgendamentos
);

// 7. autorizar a dose antes de acionar o motor
router.post(
  '/esp32/autorizar-dose',
  controllerDispenser.autorizarDose
);

// 8. registrar o resultado após o ciclo do motor
router.post(
  '/esp32/resultado-liberacao',
  controllerDispenser.registrarResultadoLiberacao
);

// 9. rota antiga de confirmação de dose
router.post(
  '/esp32/confirmar-dose',
  controllerDispenser.confirmarDose
);

// 10. rota antiga de registro de liberação
router.post(
  '/esp32/liberacao-dose',
  controllerDispenser.registrarLiberacao
);


// ROTAS DE DOSES E CONFIRMAÇÕES DO APLICATIVO


// 11. confirmar que o usuário tomou a dose
router.post(
  '/confirmar-tomada',
  autenticar,
  controllerDispenser.confirmarDoseTomada
);

// 12. listar doses pendentes do usuário
router.get(
  '/doses-pendentes/:usuario_id',
  autenticar,
  controllerDispenser.listarDosesPendentes
);

module.exports = router;