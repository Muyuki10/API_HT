async function enviarPushExpo(
  expoPushToken,
  titulo,
  mensagem,
  dados = {}
) {
  if (!expoPushToken) {
    return {
      status_envio: 'sem_token',
      erro: 'O usuário ainda não possui token push cadastrado.'
    };
  }

  try {
    const resposta = await fetch(
      'https://exp.host/--/api/v2/push/send',
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          to: expoPushToken,
          title: titulo,
          body: mensagem,
          sound: 'default',
          data: dados,
          priority: 'high'
        })
      }
    );

    const resultado = await resposta.json();
    const ticket = resultado?.data;

    if (
      !resposta.ok ||
      ticket?.status === 'error' ||
      !ticket?.id
    ) {
      return {
        status_envio: 'erro',
        erro:
          ticket?.message ||
          resultado?.errors?.[0]?.message ||
          `Expo respondeu com HTTP ${resposta.status}.`
      };
    }

    return {
      status_envio: 'enviado',
      expo_ticket_id: ticket.id,
      erro: null
    };
  } catch (erro) {
    console.error('Erro ao enviar push:', erro);

    return {
      status_envio: 'erro',
      erro: erro.message
    };
  }
}

module.exports = { enviarPushExpo };