
const express = require('express');

const routesDispenser = require('./src/routes/dispenser');
const routesMedicamentos = require('./src/routes/medicamentos');
const routesUsuarios = require('./src/routes/usuarios');
const Router_a = require('./src/routes/auth');
const routesNotificacoes = require('./src/routes/notificacoes');
const routesMigracao = require('./src/routes/migracao');
const routesConvites = require('./src/routes/convites');
const modelDispenser = require('./src/model/model_dispenser');
const { verificarAlertas } = require('./src/services/servico_alertas');

const app = express();

require('dotenv').config();

app.use(express.json());

// Rota inicial
app.get('/', (req, res) => {
  res.json({
    mensagem: 'API do HealthyTube funcionando!',
    status: 'online'
  });
});

// Rotas da API
app.use(Router_a);
app.use('/dispenser', routesDispenser);
app.use('/medicamentos', routesMedicamentos);
app.use('/usuarios', routesUsuarios);
app.use('/notificacoes', routesNotificacoes);
app.use('/migracao', routesMigracao);
app.use('/convites', routesConvites);

// Evita executar dois ciclos automáticos simultaneamente.
let cicloEmAndamento = false;
let encerrando = false;

async function executarCicloAutomatico() {
  if (cicloEmAndamento || encerrando) {
    return;
  }

  cicloEmAndamento = true;

  try {
    // 1. Processa os horários vencidos e contabiliza o estoque.
    const resultados =
      await modelDispenser.processarDosesVencidas();

    const novosDescontos = resultados.filter(
      dose => dose.desconto_realizado_agora === true
    ).length;

    const dosesSemEstoque = resultados.filter(
      dose => dose.sem_estoque === true
    ).length;

    if (novosDescontos > 0 || dosesSemEstoque > 0) {
      console.log(
        `[AGENDAMENTOS] Novos descontos: ${novosDescontos}. ` +
        `Doses sem estoque: ${dosesSemEstoque}.`
      );
    }

    // 2. Verifica e envia as notificações das doses pendentes.
    await verificarAlertas();

  } catch (erro) {
    console.error(
      '[AUTOMAÇÃO] Erro ao processar agendamentos e alertas:',
      erro
    );
  } finally {
    cicloEmAndamento = false;
  }
}

// Executa ao iniciar e depois a cada minuto.
executarCicloAutomatico();

const intervaloAutomacao = setInterval(
  executarCicloAutomatico,
  60 * 1000
);

// Porta local ou fornecida pela hospedagem.
const PORT = process.env.PORT || 3000;

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`API do HealthyTube rodando na porta ${PORT}`);
});

// Encerramento organizado da aplicação.
function encerrarServidor() {
  if (encerrando) {
    return;
  }

  encerrando = true;
  clearInterval(intervaloAutomacao);

  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGTERM', encerrarServidor);
process.on('SIGINT', encerrarServidor);
