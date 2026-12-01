
const db = require('../../db/db');

const modelNotificacoes = {
  async criar({
    usuario_id,
    titulo,
    mensagem,
    tipo,
    historico_dose_id = null
  }) {
    const query = `
      INSERT INTO notificacoes
        (usuario_id, titulo, mensagem, tipo, historico_dose_id)
      VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (usuario_id, historico_dose_id, tipo)
        WHERE historico_dose_id IS NOT NULL
      DO NOTHING
      RETURNING *;
    `;

    const { rows } = await db.query(query, [
      usuario_id,
      titulo,
      mensagem,
      tipo,
      historico_dose_id
    ]);

    return rows[0] || null;
  },

  

async apagarHistoricoPorUsuario(usuario_id) {
  const client = await db.connect();

  try {
    await client.query('BEGIN');

    // remove todas as ocorrências do usuário.
    // as entregas vinculadas são excluídas em cascata.
    const ocorrencias = await client.query(
      `DELETE FROM ocorrencias_notificacoes
       WHERE usuario_id = $1
       RETURNING id`,
      [usuario_id]
    );

    // remove as notificações do usuário.
    const notificacoes = await client.query(
      `DELETE FROM notificacoes
       WHERE usuario_id = $1
       RETURNING id`,
      [usuario_id]
    );

    await client.query('COMMIT');

    return {
      notificacoes_apagadas: notificacoes.rowCount,
      ocorrencias_apagadas: ocorrencias.rowCount,
      entregas_apagadas: 'em cascata',
      doses_apagadas: 0
    };
  } catch (erro) {
    await client.query('ROLLBACK');
    throw erro;
  } finally {
    client.release();
  }
},



  async listarPorUsuario(usuario_id) {
    const { rows } = await db.query(
      `SELECT id, usuario_id, historico_dose_id, titulo,
              mensagem, tipo, lida, criado_em
       FROM notificacoes
       WHERE usuario_id = $1
       ORDER BY criado_em DESC`,
      [usuario_id]
    );

    return rows;
  },

  async marcarComoLida(id, usuario_id) {
    const { rows } = await db.query(
      `UPDATE notificacoes
       SET lida = TRUE
       WHERE id = $1 AND usuario_id = $2
       RETURNING *`,
      [id, usuario_id]
    );

    return rows[0] || null;
  },

  async buscarDadosDaDose(historico_dose_id) {
    const { rows } = await db.query(
      `SELECT
         hd.id AS historico_dose_id,
         hd.agendamento_id,
         hd.data_horario_previsto,
         hd.status,
         hd.estoque_descontado,
         m.nome_medicamento,
         m.dosagem,
         m.quantidade_estoque,
         d.usuario_id,
         d.nome_dispenser
       FROM historico_doses hd
       JOIN agendamentos a ON a.id = hd.agendamento_id
       JOIN medicamentos m ON m.id = a.medicamento_id
       JOIN dispensers d ON d.id = m.dispenser_id
       WHERE hd.id = $1`,
      [historico_dose_id]
    );

    return rows[0] || null;
  },

  // busca novamente o estado atual imediatamente antes do envio.
  async doseContinuaPendente(historico_dose_id) {
    const { rows } = await db.query(
      `SELECT id
       FROM historico_doses
       WHERE id = $1
         AND status = 'pendente'
         AND estoque_descontado = TRUE`,
      [historico_dose_id]
    );

    return rows.length > 0;
  },

  // busca o dono do dispenser e todos os responsáveis vinculados.
  // o apelido é específico para cada vínculo.
  async listarDestinatariosDose(usuarioDependenteId) {
    const { rows } = await db.query(
      `SELECT
         u.id AS usuario_id,
         u.nome AS nome_destinatario,
         u.expo_push_token,
         NULL::VARCHAR AS apelido,
         'dependente' AS papel
       FROM usuarios u
       WHERE u.id = $1

       UNION ALL

       SELECT
         responsavel.id AS usuario_id,
         responsavel.nome AS nome_destinatario,
         responsavel.expo_push_token,
         COALESCE(
           NULLIF(TRIM(rd.apelido), ''),
           dependente.nome
         ) AS apelido,
         'responsavel' AS papel
       FROM responsaveis_dependentes rd
       JOIN usuarios responsavel
         ON responsavel.id = rd.responsavel_id
       JOIN usuarios dependente
         ON dependente.id = rd.dependente_id
       WHERE rd.dependente_id = $1
         AND responsavel.id <> dependente.id
         AND responsavel.tipo_usuario IN ('responsavel', 'ambos')

       ORDER BY usuario_id`,
      [usuarioDependenteId]
    );

    return rows;
  },

  // cria uma ocorrência somente se a dose ainda estiver pendente.
  async registrarOcorrenciaSeNecessaria(dose) {
    const client = await db.connect();

    try {
      await client.query('BEGIN');

      const resultadoDose = await client.query(
        `SELECT id, status, estoque_descontado
         FROM historico_doses
         WHERE id = $1
         FOR UPDATE`,
        [dose.historico_dose_id]
      );

      if (resultadoDose.rows.length === 0) {
        await client.query('COMMIT');
        return null;
      }

      const doseAtual = resultadoDose.rows[0];

      if (
        doseAtual.status !== 'pendente' ||
        doseAtual.estoque_descontado !== true
      ) {
        await client.query('COMMIT');
        return null;
      }

      const resultadoAnterior = await client.query(
        `SELECT
           COUNT(*)::INTEGER AS total_ocorrencias,
           MAX(criado_em) AS ultima_ocorrencia
         FROM ocorrencias_notificacoes
         WHERE historico_dose_id = $1`,
        [dose.historico_dose_id]
      );

      const total = resultadoAnterior.rows[0].total_ocorrencias;
      const ultima = resultadoAnterior.rows[0].ultima_ocorrencia;

      if (ultima) {
        const intervalo = await client.query(
          `SELECT
             $1::timestamptz <=
             CURRENT_TIMESTAMP - INTERVAL '5 minutes'
             AS pode_enviar`,
          [ultima]
        );

        if (!intervalo.rows[0].pode_enviar) {
          await client.query('COMMIT');
          return null;
        }
      }

      const primeiroAlerta = total === 0;
      const tipo = primeiroAlerta
        ? 'lembrete_dose'
        : 'alerta_esquecimento';

      const titulo = primeiroAlerta
        ? 'Hora do medicamento'
        : 'Medicamento pendente';

      const mensagem = primeiroAlerta
        ? `Está na hora de tomar ${dose.nome_medicamento}.`
        : `O medicamento ${dose.nome_medicamento} continua pendente.`;

      const insercao = await client.query(
        `INSERT INTO ocorrencias_notificacoes
           (historico_dose_id, usuario_id, tipo, titulo,
            mensagem, status_envio)
         VALUES ($1, $2, $3, $4, $5, 'pendente')
         RETURNING *`,
        [
          dose.historico_dose_id,
          dose.usuario_id,
          tipo,
          titulo,
          mensagem
        ]
      );

      await client.query('COMMIT');

      return {
        ...insercao.rows[0],
        total_ocorrencias: total,
        tipo,
        titulo,
        mensagem
      };
    } catch (erro) {
      await client.query('ROLLBACK');
      throw erro;
    } finally {
      client.release();
    }
  },

  // registra uma entrega por ocorrência e destinatário.
  async registrarEntrega(ocorrencia_id, usuario_id) {
    const { rows } = await db.query(
      `INSERT INTO entregas_notificacoes
         (ocorrencia_id, usuario_id, status_envio)
       VALUES ($1, $2, 'pendente')
       ON CONFLICT (ocorrencia_id, usuario_id)
       DO NOTHING
       RETURNING *`,
      [ocorrencia_id, usuario_id]
    );

    return rows[0] || null;
  },

  async atualizarResultadoEntrega(
    entrega_id,
    status_envio,
    expo_ticket_id = null,
    erro = null,
    notificacao_id = null
  ) {
    const { rows } = await db.query(
      `UPDATE entregas_notificacoes
       SET status_envio = $2,
           expo_ticket_id = $3,
           erro = $4,
           notificacao_id = COALESCE($5, notificacao_id)
       WHERE id = $1
       RETURNING *`,
      [
        entrega_id,
        status_envio,
        expo_ticket_id,
        erro,
        notificacao_id
      ]
    );

    return rows[0] || null;
  },

  async atualizarResultadoOcorrencia(
    ocorrencia_id,
    status_envio,
    expo_ticket_id = null,
    erro = null,
    notificacao_id = null
  ) {
    const { rows } = await db.query(
      `UPDATE ocorrencias_notificacoes
       SET status_envio = $2,
           expo_ticket_id = $3,
           erro = $4,
           notificacao_id = COALESCE($5, notificacao_id)
       WHERE id = $1
       RETURNING *`,
      [
        ocorrencia_id,
        status_envio,
        expo_ticket_id,
        erro,
        notificacao_id
      ]
    );

    return rows[0] || null;
  },

  async registrarTokenPush(usuario_id, expo_push_token) {
    const { rows } = await db.query(
      `UPDATE usuarios
       SET expo_push_token = $2
       WHERE id = $1
       RETURNING id`,
      [usuario_id, expo_push_token]
    );

    return rows[0] || null;
  },

  async listarOcorrenciasPorUsuario(usuario_id) {
    const { rows } = await db.query(
      `SELECT
         o.id AS ocorrencia_id,
         o.historico_dose_id,
         o.notificacao_id,
         o.tipo,
         o.titulo,
         o.mensagem,
         o.status_envio,
         o.expo_ticket_id,
         o.erro,
         o.criado_em,
         hd.status AS status_dose,
         hd.data_horario_previsto,
         hd.data_horario_retirado,
         m.nome_medicamento,
         m.dosagem,
         m.quantidade_estoque,
         d.nome_dispenser
       FROM ocorrencias_notificacoes o
       JOIN historico_doses hd
         ON hd.id = o.historico_dose_id
       JOIN agendamentos a
         ON a.id = hd.agendamento_id
       JOIN medicamentos m
         ON m.id = a.medicamento_id
       JOIN dispensers d
         ON d.id = m.dispenser_id
       WHERE d.usuario_id = $1
       ORDER BY o.criado_em DESC`,
      [usuario_id]
    );

    return rows;
  },

  async listarDosesParaAlerta() {
    const { rows } = await db.query(
      `SELECT
         hd.id AS historico_dose_id,
         hd.agendamento_id,
         hd.data_horario_previsto,
         hd.status,
         hd.estoque_descontado,
         m.nome_medicamento,
         m.dosagem,
         m.quantidade_estoque,
         d.usuario_id,
         d.nome_dispenser
       FROM historico_doses hd
       JOIN agendamentos a ON a.id = hd.agendamento_id
       JOIN medicamentos m ON m.id = a.medicamento_id
       JOIN dispensers d ON d.id = m.dispenser_id
       WHERE hd.status = 'pendente'
         AND hd.estoque_descontado = TRUE
         AND hd.data_horario_previsto <= CURRENT_TIMESTAMP
         AND (
           NOT EXISTS (
             SELECT 1
             FROM ocorrencias_notificacoes o
             WHERE o.historico_dose_id = hd.id
           )
           OR (
             SELECT MAX(o.criado_em)
             FROM ocorrencias_notificacoes o
             WHERE o.historico_dose_id = hd.id
           ) <= CURRENT_TIMESTAMP - INTERVAL '5 minutes'
         )
       ORDER BY hd.data_horario_previsto ASC`
    );

    return rows;
  }
};

module.exports = modelNotificacoes;
