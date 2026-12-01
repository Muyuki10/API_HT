
const db = require('../../db/db');

const FUSO_HORARIO = 'America/Sao_Paulo';

// verifica se o horário previsto foi apagado do histórico.
function horarioFoiLimpo(agendamento) {
  if (
    !agendamento ||
    !agendamento.ultima_limpeza_em ||
    !agendamento.data_horario_previsto
  ) {
    return false;
  }

  return (
    new Date(agendamento.data_horario_previsto).getTime() <=
    new Date(agendamento.ultima_limpeza_em).getTime()
  );
}

// cria ou recupera a dose e contabiliza o estoque uma única vez.
// deve ser chamada dentro de uma transação.
async function contabilizarDose(
  client,
  agendamento_id,
  data_horario_previsto
) {
  // proteção adicional: não recria doses anteriores à última limpeza.
  const verificacao = await client.query(
    `
      SELECT hl.limpo_em AS ultima_limpeza_em
      FROM agendamentos a
      JOIN medicamentos m ON m.id = a.medicamento_id
      JOIN dispensers d ON d.id = m.dispenser_id
      LEFT JOIN historico_limpezas hl
        ON hl.usuario_id = d.usuario_id
      WHERE a.id = $1
        AND a.ativo = TRUE;
    `,
    [agendamento_id]
  );

  if (verificacao.rows.length === 0) {
    return null;
  }

  const ultimaLimpeza = verificacao.rows[0].ultima_limpeza_em;

  if (
    ultimaLimpeza &&
    new Date(data_horario_previsto).getTime() <=
      new Date(ultimaLimpeza).getTime()
  ) {
    return null;
  }

  const insercao = await client.query(
    `
      INSERT INTO historico_doses (
        agendamento_id,
        data_horario_previsto,
        data_horario_retirado,
        status,
        estoque_descontado,
        contabilizacao_processada,
        status_liberacao
      )
      VALUES (
        $1, $2, NULL, 'pendente', FALSE, FALSE, 'nao_iniciada'
      )
      ON CONFLICT (agendamento_id, data_horario_previsto)
      DO NOTHING
      RETURNING *;
    `,
    [agendamento_id, data_horario_previsto]
  );

  const resultadoDose = await client.query(
    `
      SELECT *
      FROM historico_doses
      WHERE agendamento_id = $1
        AND data_horario_previsto = $2
      FOR UPDATE;
    `,
    [agendamento_id, data_horario_previsto]
  );

  if (resultadoDose.rows.length === 0) {
    throw new Error('Não foi possível registrar a dose.');
  }

  const dose = resultadoDose.rows[0];

  if (dose.contabilizacao_processada === true) {
    return {
      ...dose,
      sem_estoque: dose.status_liberacao === 'sem_estoque',
      desconto_realizado_agora: false,
      liberacao_ja_registrada: insercao.rows.length === 0
    };
  }

  if (dose.status !== 'pendente') {
    const atualizacao = await client.query(
      `
        UPDATE historico_doses
        SET contabilizacao_processada = TRUE
        WHERE id = $1
        RETURNING *;
      `,
      [dose.id]
    );

    return {
      ...atualizacao.rows[0],
      sem_estoque: false,
      desconto_realizado_agora: false
    };
  }

  const resultadoMedicamento = await client.query(
    `
      SELECT
        m.id AS medicamento_id,
        m.quantidade_estoque
      FROM agendamentos a
      JOIN medicamentos m ON m.id = a.medicamento_id
      WHERE a.id = $1
      FOR UPDATE OF m;
    `,
    [agendamento_id]
  );

  if (resultadoMedicamento.rows.length === 0) {
    throw new Error('Medicamento do agendamento não encontrado.');
  }

  const medicamento = resultadoMedicamento.rows[0];

  const desconto = await client.query(
    `
      UPDATE medicamentos
      SET quantidade_estoque = quantidade_estoque - 1
      WHERE id = $1
        AND quantidade_estoque > 0
      RETURNING quantidade_estoque;
    `,
    [medicamento.medicamento_id]
  );

  if (desconto.rows.length === 0) {
    const atualizacao = await client.query(
      `
        UPDATE historico_doses
        SET contabilizacao_processada = TRUE,
            estoque_descontado = FALSE,
            status_liberacao = 'sem_estoque'
        WHERE id = $1
        RETURNING *;
      `,
      [dose.id]
    );

    return {
      ...atualizacao.rows[0],
      sem_estoque: true,
      desconto_realizado_agora: false,
      quantidade_estoque_atual: medicamento.quantidade_estoque
    };
  }

  const atualizacao = await client.query(
    `
      UPDATE historico_doses
      SET estoque_descontado = TRUE,
          contabilizacao_processada = TRUE,
          status_liberacao = 'nao_iniciada'
      WHERE id = $1
      RETURNING *;
    `,
    [dose.id]
  );

  return {
    ...atualizacao.rows[0],
    sem_estoque: false,
    desconto_realizado_agora: true,
    quantidade_estoque_atual: desconto.rows[0].quantidade_estoque
  };
}

// calcula o horário previsto e consulta a última limpeza.
async function buscarHorarioPrevisto(
  client,
  agendamento_id,
  referencia
) {
  const resultado = await client.query(
    `
      SELECT
        a.id AS agendamento_id,
        a.horario_programado,
        a.dias_semana,
        m.id AS medicamento_id,
        hl.limpo_em AS ultima_limpeza_em,

        (
          date_trunc(
            'day',
            $2::timestamptz AT TIME ZONE $3
          ) + a.horario_programado
        ) AT TIME ZONE $3 AS data_horario_previsto,

        (
          (
            date_trunc(
              'day',
              $2::timestamptz AT TIME ZONE $3
            ) + a.horario_programado
          ) AT TIME ZONE $3
        ) <= $2::timestamptz AS horario_vencido,

        (
          EXTRACT(
            ISODOW FROM $2::timestamptz AT TIME ZONE $3
          )::int::text = ANY(
            string_to_array(
              REPLACE(COALESCE(a.dias_semana, ''), ' ', ''),
              ','
            )
          )
        ) AS dia_programado,

        (
          $2::timestamptz >= (
            (
              date_trunc(
                'day',
                $2::timestamptz AT TIME ZONE $3
              ) + a.horario_programado
            ) AT TIME ZONE $3
          )
          AND $2::timestamptz <= (
            (
              (
                date_trunc(
                  'day',
                  $2::timestamptz AT TIME ZONE $3
                ) + a.horario_programado
              ) AT TIME ZONE $3
              + INTERVAL '2 minutes'
            )
          )
        ) AS janela_liberacao_valida

      FROM agendamentos a
      JOIN medicamentos m ON m.id = a.medicamento_id
      JOIN dispensers d ON d.id = m.dispenser_id
      LEFT JOIN historico_limpezas hl
        ON hl.usuario_id = d.usuario_id
      WHERE a.id = $1
        AND a.ativo = TRUE
      FOR UPDATE OF a;
    `,
    [agendamento_id, referencia, FUSO_HORARIO]
  );

  return resultado.rows[0] || null;
}

const modelDispenser = {
  // 1. cadastrar dispenser
  async criar(dados) {
    const { usuario_id, codigo_qr, nome_dispenser } = dados;

    const query = `
      INSERT INTO dispensers (
        usuario_id,
        codigo_qr,
        nome_dispenser,
        status_conexao
      )
      VALUES ($1, $2, $3, 'offline')
      RETURNING *;
    `;

    const { rows } = await db.query(query, [
      usuario_id,
      codigo_qr,
      nome_dispenser
    ]);

    return rows[0];
  },

  // 2. buscar dispenser pelo QR Code
  async buscarPorQrCode(codigo_qr) {
    const { rows } = await db.query(
      'SELECT * FROM dispensers WHERE codigo_qr = $1;',
      [codigo_qr]
    );

    return rows[0] || null;
  },

  // 3. listar dispensers do usuário
  async listarPorUsuario(usuario_id) {
    const query = `
      SELECT
        id,
        usuario_id,
        codigo_qr,
        nome_dispenser,
        status_bateria,
        status_conexao,
        ultimo_ping
      FROM dispensers
      WHERE usuario_id = $1
      ORDER BY id DESC;
    `;

    const { rows } = await db.query(query, [usuario_id]);
    return rows;
  },

  // 4. atualizar dispenser
  async atualizar(id, dados) {
    const { nome_dispenser } = dados;

    const query = `
      UPDATE dispensers
      SET nome_dispenser = $1
      WHERE id = $2
      RETURNING *;
    `;

    const { rows } = await db.query(query, [nome_dispenser, id]);
    return rows[0] || null;
  },

  // 5. excluir dispenser
  async deletar(id) {
    const { rows } = await db.query(
      'DELETE FROM dispensers WHERE id = $1 RETURNING id;',
      [id]
    );

    return rows.length > 0;
  },

  // 6. atualizar conexão e bateria do ESP32
  async atualizarPing(codigo_qr, status_bateria) {
    const query = `
      UPDATE dispensers
      SET
        status_bateria = COALESCE($1, status_bateria),
        status_conexao = 'online',
        ultimo_ping = CURRENT_TIMESTAMP
      WHERE codigo_qr = $2
      RETURNING
        id,
        codigo_qr,
        status_bateria,
        status_conexao,
        ultimo_ping;
    `;

    const { rows } = await db.query(query, [
      status_bateria,
      codigo_qr
    ]);

    return rows[0] || null;
  },

  // 7. buscar agendamentos do dispenser
  async buscarAgendamentosPendentes(codigo_qr) {
    const query = `
      SELECT
        a.id AS agendamento_id,
        a.horario_programado,
        a.dias_semana,
        m.nome_medicamento,
        m.dosagem,
        m.compartimento_num,
        m.quantidade_estoque
      FROM agendamentos a
      INNER JOIN medicamentos m ON a.medicamento_id = m.id
      INNER JOIN dispensers d ON m.dispenser_id = d.id
      WHERE d.codigo_qr = $1
        AND a.ativo = TRUE
      ORDER BY a.id;
    `;

    const { rows } = await db.query(query, [codigo_qr]);
    return rows;
  },

  // 8. buscar dados de um agendamento
  async buscarDadosDoAgendamento(agendamento_id) {
    const query = `
      SELECT
        a.id AS agendamento_id,
        a.horario_programado,
        a.dias_semana,
        a.ativo,
        m.id AS medicamento_id,
        m.nome_medicamento,
        m.dosagem,
        m.quantidade_estoque,
        d.usuario_id,
        d.nome_dispenser,
        d.codigo_qr
      FROM agendamentos a
      INNER JOIN medicamentos m ON m.id = a.medicamento_id
      INNER JOIN dispensers d ON d.id = m.dispenser_id
      WHERE a.id = $1;
    `;

    const { rows } = await db.query(query, [agendamento_id]);
    return rows[0] || null;
  },

  // 9. processar horários vencidos de hoje.
  // ignora os horários que já existiam antes da última limpeza.
  async processarDosesVencidas() {
    const client = await db.connect();
    const resultados = [];

    try {
      await client.query('BEGIN');

      const agendamentos = await client.query(
        `
          SELECT
            a.id AS agendamento_id,
            (
              date_trunc(
                'day',
                CURRENT_TIMESTAMP AT TIME ZONE $1
              ) + a.horario_programado
            ) AT TIME ZONE $1 AS data_horario_previsto
          FROM agendamentos a
          JOIN medicamentos m ON m.id = a.medicamento_id
          JOIN dispensers d ON d.id = m.dispenser_id
          LEFT JOIN historico_limpezas hl
            ON hl.usuario_id = d.usuario_id
          WHERE
            a.ativo = TRUE
            AND a.horario_programado <=
              (CURRENT_TIMESTAMP AT TIME ZONE $1)::time
            AND (
              ',' || REPLACE(
                COALESCE(a.dias_semana, ''),
                ' ',
                ''
              ) || ','
            ) LIKE (
              '%,' ||
              EXTRACT(
                ISODOW FROM CURRENT_TIMESTAMP AT TIME ZONE $1
              )::int ||
              ',%'
            )
            AND (
              (
                date_trunc(
                  'day',
                  CURRENT_TIMESTAMP AT TIME ZONE $1
                ) + a.horario_programado
              ) AT TIME ZONE $1
            ) > COALESCE(
              hl.limpo_em,
              '-infinity'::timestamptz
            )
          ORDER BY a.id
          FOR UPDATE OF a;
        `,
        [FUSO_HORARIO]
      );

      for (const agendamento of agendamentos.rows) {
        const dose = await contabilizarDose(
          client,
          agendamento.agendamento_id,
          agendamento.data_horario_previsto
        );

        // uma dose anterior à limpeza não é recriada.
        if (dose) {
          resultados.push({
            agendamento_id: agendamento.agendamento_id,
            ...dose
          });
        }
      }

      await client.query('COMMIT');
      return resultados;
    } catch (erro) {
      await client.query('ROLLBACK');
      throw erro;
    } finally {
      client.release();
    }
  },

  // 10. autorizar dose antes de acionar o motor.
  async autorizarDose(agendamento_id, referencia) {
    const client = await db.connect();

    try {
      await client.query('BEGIN');

      const agendamento = await buscarHorarioPrevisto(
        client,
        agendamento_id,
        referencia
      );

      if (!agendamento) {
        await client.query('COMMIT');
        return null;
      }

      if (horarioFoiLimpo(agendamento)) {
        await client.query('COMMIT');
        return {
          autorizada: false,
          mensagem: 'Este horário pertence a um histórico já apagado.'
        };
      }

      if (
        agendamento.horario_vencido !== true ||
        agendamento.dia_programado !== true ||
        agendamento.janela_liberacao_valida !== true
      ) {
        await client.query('COMMIT');
        return {
          autorizada: false,
          mensagem: 'Fora do horário permitido para liberação.'
        };
      }

      const dose = await contabilizarDose(
        client,
        agendamento_id,
        agendamento.data_horario_previsto
      );

      if (!dose) {
        await client.query('COMMIT');
        return {
          autorizada: false,
          mensagem: 'Este horário pertence a um histórico já apagado.'
        };
      }

      if (dose.status !== 'pendente') {
        await client.query('COMMIT');

        return {
          autorizada: false,
          mensagem: 'A dose já foi finalizada.',
          status_liberacao: dose.status_liberacao
        };
      }

      if (
        dose.sem_estoque === true ||
        dose.status_liberacao === 'sem_estoque' ||
        dose.estoque_descontado !== true
      ) {
        await client.query('COMMIT');

        return {
          autorizada: false,
          sem_estoque: true,
          status_liberacao: dose.status_liberacao,
          historico_dose_id: dose.id
        };
      }

      const atualizacao = await client.query(
        `
          UPDATE historico_doses
          SET status_liberacao = 'em_andamento',
              liberacao_iniciada_em = CURRENT_TIMESTAMP,
              erro_liberacao = NULL
          WHERE id = $1
            AND status = 'pendente'
            AND estoque_descontado = TRUE
            AND contabilizacao_processada = TRUE
            AND status_liberacao = 'nao_iniciada'
          RETURNING *;
        `,
        [dose.id]
      );

      if (atualizacao.rows.length === 0) {
        await client.query('COMMIT');

        return {
          autorizada: false,
          mensagem: 'A dose já foi iniciada ou processada.',
          status_liberacao: dose.status_liberacao
        };
      }

      await client.query('COMMIT');

      return {
        autorizada: true,
        historico_dose_id: atualizacao.rows[0].id,
        status_liberacao: 'em_andamento',
        dose: atualizacao.rows[0]
      };
    } catch (erro) {
      await client.query('ROLLBACK');
      throw erro;
    } finally {
      client.release();
    }
  },

  // 11. registrar o resultado do ciclo do motor.
  async registrarResultadoLiberacao(
    historico_dose_id,
    resultado,
    mensagemErro = null
  ) {
    if (!['confirmada', 'falha'].includes(resultado)) {
      throw new Error('Resultado de liberação inválido.');
    }

    const client = await db.connect();

    try {
      await client.query('BEGIN');

      const atualizacao = await client.query(
        `
          UPDATE historico_doses
          SET status_liberacao = $2,
              liberacao_finalizada_em = CURRENT_TIMESTAMP,
              erro_liberacao = $3
          WHERE id = $1
            AND status = 'pendente'
            AND status_liberacao = 'em_andamento'
          RETURNING *;
        `,
        [
          historico_dose_id,
          resultado,
          resultado === 'falha' ? mensagemErro : null
        ]
      );

      if (atualizacao.rows.length === 0) {
        await client.query('COMMIT');
        return null;
      }

      await client.query('COMMIT');
      return atualizacao.rows[0];
    } catch (erro) {
      await client.query('ROLLBACK');
      throw erro;
    } finally {
      client.release();
    }
  },

  // 12. registrar liberação, mantendo compatibilidade com a rota antiga.
  async registrarLiberacaoDose(
    agendamento_id,
    referencia
  ) {
    const client = await db.connect();

    try {
      await client.query('BEGIN');

      const agendamento = await buscarHorarioPrevisto(
        client,
        agendamento_id,
        referencia
      );

      if (
        !agendamento ||
        agendamento.horario_vencido !== true ||
        agendamento.dia_programado !== true ||
        horarioFoiLimpo(agendamento)
      ) {
        await client.query('COMMIT');
        return null;
      }

      const dose = await contabilizarDose(
        client,
        agendamento_id,
        agendamento.data_horario_previsto
      );

      await client.query('COMMIT');
      return dose;
    } catch (erro) {
      await client.query('ROLLBACK');
      throw erro;
    } finally {
      client.release();
    }
  },

  // 13. confirmar dose tomada pelo aplicativo.
  async confirmarDoseTomada(historico_dose_id) {
    const query = `
      UPDATE historico_doses
      SET
        status = 'tomado',
        data_horario_retirado = CURRENT_TIMESTAMP
      WHERE id = $1
        AND status = 'pendente'
      RETURNING *;
    `;

    const { rows } = await db.query(query, [historico_dose_id]);
    return rows[0] || null;
  },

  // 14. listar doses pendentes de um usuário.
  async listarDosesPendentes(usuario_id) {
    await this.processarDosesVencidas();

    const query = `
      SELECT
        hd.id AS historico_dose_id,
        hd.agendamento_id,
        hd.data_horario_previsto,
        hd.status,
        hd.estoque_descontado,
        hd.contabilizacao_processada,
        hd.status_liberacao,
        hd.liberacao_iniciada_em,
        hd.liberacao_finalizada_em,
        hd.erro_liberacao,
        m.nome_medicamento,
        m.dosagem,
        m.quantidade_estoque,
        d.nome_dispenser
      FROM historico_doses hd
      JOIN agendamentos a ON a.id = hd.agendamento_id
      JOIN medicamentos m ON m.id = a.medicamento_id
      JOIN dispensers d ON d.id = m.dispenser_id
      WHERE d.usuario_id = $1
        AND hd.status = 'pendente'
      ORDER BY hd.data_horario_previsto ASC;
    `;

    const { rows } = await db.query(query, [usuario_id]);
    return rows;
  },

  // 15. registrar histórico legado.
  async registrarHistoricoDose(agendamento_id, status) {
    const query = `
      INSERT INTO historico_doses (
        agendamento_id,
        data_horario_previsto,
        data_horario_retirado,
        status,
        estoque_descontado,
        contabilizacao_processada,
        status_liberacao
      )
      VALUES (
        $1,
        CURRENT_TIMESTAMP,
        CASE WHEN $2 = 'tomado'
          THEN CURRENT_TIMESTAMP
          ELSE NULL
        END,
        $2,
        FALSE,
        TRUE,
        'legado'
      )
      RETURNING *;
    `;

    const { rows } = await db.query(query, [
      agendamento_id,
      status
    ]);

    return rows[0];
  }
};

module.exports = modelDispenser;
