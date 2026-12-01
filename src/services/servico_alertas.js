
const modelNotificacoes = require('../model/model_notificacoes');
const { enviarPushExpo } = require('./servico_push');

let verificacaoEmAndamento = false;

async function processarDose(dose) {
  const ocorrencia =
    await modelNotificacoes.registrarOcorrenciaSeNecessaria(dose);

  if (!ocorrencia) return false;

  const destinatarios =
    await modelNotificacoes.listarDestinatariosDose(dose.usuario_id);

  let enviados = 0;
  let erros = 0;

  for (const destinatario of destinatarios) {
    // Não envia alertas de uma dose que já foi confirmada.
    const pendente = await modelNotificacoes.doseContinuaPendente(
      dose.historico_dose_id
    );

    if (!pendente) {
      console.log(
        `[ALERTAS] Dose ${dose.historico_dose_id} já foi confirmada.`
      );
      break;
    }

    const entrega = await modelNotificacoes.registrarEntrega(
      ocorrencia.id,
      destinatario.usuario_id
    );

    // evita processar duas vezes o mesmo destinatário na ocorrência.
    if (!entrega) continue;

    let titulo;
    let mensagem;

    if (destinatario.papel === 'responsavel') {
      const apelido = destinatario.apelido || destinatario.nome_destinatario;

      if (ocorrencia.tipo === 'lembrete_dose') {
        titulo = 'Hora do medicamento';
        mensagem = `Está na hora do remédio do ${apelido}.`;
      } else {
        titulo = 'Medicamento pendente';
        mensagem = `${apelido} ainda não tomou o remédio.`;
      }
    } else {
      titulo = ocorrencia.titulo;
      mensagem = ocorrencia.tipo === 'lembrete_dose'
        ? `Está na hora de tomar ${dose.nome_medicamento}. Confirme no aplicativo quando tomar.`
        : `O medicamento ${dose.nome_medicamento} continua pendente. Confirme no aplicativo quando tomar.`;
    }

    try {
      // guarda a notificação visível no aplicativo.
      const notificacao = await modelNotificacoes.criar({
        usuario_id: destinatario.usuario_id,
        historico_dose_id: dose.historico_dose_id,
        titulo,
        mensagem,
        tipo: ocorrencia.tipo
      });

      // verifica mais uma vez imediatamente antes do push.
      const aindaPendente =
        await modelNotificacoes.doseContinuaPendente(
          dose.historico_dose_id
        );

      if (!aindaPendente) {
        await modelNotificacoes.atualizarResultadoEntrega(
          entrega.id,
          'cancelado',
          null,
          'A dose foi confirmada antes do envio.',
          notificacao?.id || null
        );
        break;
      }

      const resultadoPush = await enviarPushExpo(
        destinatario.expo_push_token,
        titulo,
        mensagem,
        {
          tipo: 'healthytube_dose',
          historico_dose_id: dose.historico_dose_id
        }
      );

      await modelNotificacoes.atualizarResultadoEntrega(
        entrega.id,
        resultadoPush.status_envio,
        resultadoPush.expo_ticket_id || null,
        resultadoPush.erro || null,
        notificacao?.id || null
      );

      if (resultadoPush.status_envio === 'enviado') {
        enviados++;
      } else {
        erros++;
      }

      console.log(
        `[ALERTAS] Dose ${dose.historico_dose_id}, ` +
        `usuário ${destinatario.usuario_id}: ` +
        resultadoPush.status_envio
      );
    } catch (erro) {
      erros++;

      console.error(
        `[ALERTAS] Erro para usuário ${destinatario.usuario_id}:`,
        erro
      );

      await modelNotificacoes.atualizarResultadoEntrega(
        entrega.id,
        'erro',
        null,
        erro.message
      );
    }
  }

  let statusGeral = 'enviado';

  if (enviados === 0 && erros > 0) {
    statusGeral = 'erro';
  } else if (erros > 0) {
    statusGeral = 'parcial';
  } else if (enviados === 0) {
    statusGeral = 'sem_destinatarios';
  }

  await modelNotificacoes.atualizarResultadoOcorrencia(
    ocorrencia.id,
    statusGeral
  );

  console.log(
    `[ALERTAS] Dose ${dose.historico_dose_id}: ` +
    `${enviados} envio(s) concluído(s), ${erros} erro(s).`
  );

  return true;
}

async function verificarAlertas() {
  if (verificacaoEmAndamento) return;

  verificacaoEmAndamento = true;

  try {
    const doses = await modelNotificacoes.listarDosesParaAlerta();
    let processadas = 0;

    for (const dose of doses) {
      if (await processarDose(dose)) {
        processadas++;
      }
    }

    if (doses.length > 0) {
      console.log(
        `[ALERTAS] Doses elegíveis: ${doses.length}. ` +
        `Ocorrências processadas: ${processadas}.`
      );
    }
  } catch (erro) {
    console.error('[ALERTAS] Erro ao verificar alertas:', erro);
  } finally {
    verificacaoEmAndamento = false;
  }
}

module.exports = { verificarAlertas };
