
const express = require('express');
const router = express.Router();
const db = require('../../db/db');

async function obterTipoColuna(client, tabela, coluna) {
  const { rows } = await client.query(
    `
      SELECT format_type(a.atttypid, a.atttypmod) AS tipo
      FROM pg_attribute a
      JOIN pg_class t ON t.oid = a.attrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
      WHERE n.nspname = current_schema()
        AND t.relname = $1
        AND a.attname = $2
        AND a.attnum > 0
        AND NOT a.attisdropped;
    `,
    [tabela, coluna]
  );

  if (!rows.length) {
    throw new Error(
      `Não foi possível encontrar ${tabela}.${coluna}.`
    );
  }

  return rows[0].tipo;
}

async function colunaExiste(client, tabela, coluna) {
  const { rows } = await client.query(
    `
      SELECT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = $1
          AND column_name = $2
      ) AS existe;
    `,
    [tabela, coluna]
  );

  return rows[0].existe;
}

router.post('/notificacoes', async (req, res) => {
  const segredo = req.headers['x-migration-secret'];

  if (
    !process.env.MIGRATION_SECRET ||
    segredo !== process.env.MIGRATION_SECRET
  ) {
    return res.status(401).json({
      sucesso: false,
      mensagem: 'Não autorizado.'
    });
  }

  let client;

  try {
    client = await db.connect();
    await client.query('BEGIN');

    // tipos reais dos identificadores.
    const tipoDose = await obterTipoColuna(
      client,
      'historico_doses',
      'id'
    );

    const tipoUsuario = await obterTipoColuna(
      client,
      'usuarios',
      'id'
    );

    const tipoNotificacao = await obterTipoColuna(
      client,
      'notificacoes',
      'id'
    );

    // vincula notificações às doses.
    await client.query(`
      ALTER TABLE notificacoes
      ADD COLUMN IF NOT EXISTS historico_dose_id ${tipoDose}
      REFERENCES historico_doses(id);
    `);

    // evita notificações principais duplicadas por dose e tipo.
    await client.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS
      uq_notificacao_dose_tipo
      ON notificacoes (historico_dose_id, tipo)
      WHERE historico_dose_id IS NOT NULL;
    `);

    // token utilizado para notificações push.
    await client.query(`
      ALTER TABLE usuarios
      ADD COLUMN IF NOT EXISTS expo_push_token TEXT;
    `);

    // registra se houve desconto real do estoque.
    await client.query(`
      ALTER TABLE historico_doses
      ADD COLUMN IF NOT EXISTS estoque_descontado
      BOOLEAN NOT NULL DEFAULT FALSE;
    `);

    // verifica se a contabilização já existia.
    const contabilizacaoJaExistia = await colunaExiste(
      client,
      'historico_doses',
      'contabilizacao_processada'
    );

    await client.query(`
      ALTER TABLE historico_doses
      ADD COLUMN IF NOT EXISTS contabilizacao_processada
      BOOLEAN NOT NULL DEFAULT FALSE;
    `);

    // não desconta estoque retroativamente de registros antigos.
    if (!contabilizacaoJaExistia) {
      await client.query(`
        UPDATE historico_doses
        SET contabilizacao_processada = TRUE;
      `);
    }

  
    // CONTROLE DA LIBERAÇÃO FÍSICA PELO ESP32
  

    await client.query(`
      ALTER TABLE historico_doses
      ADD COLUMN IF NOT EXISTS status_liberacao
      VARCHAR(20) NOT NULL DEFAULT 'legado';
    `);

    await client.query(`
      ALTER TABLE historico_doses
      ADD COLUMN IF NOT EXISTS liberacao_iniciada_em
      TIMESTAMPTZ;
    `);

    await client.query(`
      ALTER TABLE historico_doses
      ADD COLUMN IF NOT EXISTS liberacao_finalizada_em
      TIMESTAMPTZ;
    `);

    await client.query(`
      ALTER TABLE historico_doses
      ADD COLUMN IF NOT EXISTS erro_liberacao TEXT;
    `);

    // valores permitidos para o estado da liberação.
    await client.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1
          FROM pg_constraint
          WHERE conname = 'ck_historico_doses_status_liberacao'
            AND conrelid = 'historico_doses'::regclass
        ) THEN
          ALTER TABLE historico_doses
          ADD CONSTRAINT ck_historico_doses_status_liberacao
          CHECK (
            status_liberacao IN (
              'legado',
              'nao_iniciada',
              'em_andamento',
              'confirmada',
              'falha',
              'sem_estoque'
            )
          );
        END IF;
      END
      $$;
    `);

  
    // HISTÓRICO DE TENTATIVAS DE NOTIFICAÇÃO
  

    await client.query(`
      CREATE TABLE IF NOT EXISTS ocorrencias_notificacoes (
        id BIGSERIAL PRIMARY KEY,

        historico_dose_id ${tipoDose} NOT NULL
          REFERENCES historico_doses(id) ON DELETE CASCADE,

        usuario_id ${tipoUsuario} NOT NULL
          REFERENCES usuarios(id) ON DELETE CASCADE,

        notificacao_id ${tipoNotificacao}
          REFERENCES notificacoes(id) ON DELETE SET NULL,

        tipo VARCHAR(40) NOT NULL,
        titulo TEXT NOT NULL,
        mensagem TEXT NOT NULL,

        criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

        status_envio VARCHAR(20) NOT NULL DEFAULT 'pendente',
        expo_ticket_id TEXT,
        erro TEXT
      );
    `);

    await client.query(`
      CREATE INDEX IF NOT EXISTS
      idx_ocorrencias_dose_data
      ON ocorrencias_notificacoes
      (historico_dose_id, criado_em DESC);
    `);

    await client.query(`
      CREATE INDEX IF NOT EXISTS
      idx_ocorrencias_usuario_data
      ON ocorrencias_notificacoes
      (usuario_id, criado_em DESC);
    `);

  
    // PROTEÇÃO CONTRA DOSES DUPLICADAS
  

    const duplicadas = await client.query(`
      SELECT
        agendamento_id,
        data_horario_previsto,
        COUNT(*) AS total
      FROM historico_doses
      GROUP BY agendamento_id, data_horario_previsto
      HAVING COUNT(*) > 1
      LIMIT 1;
    `);

    if (duplicadas.rows.length > 0) {
      throw new Error(
        'Existem doses duplicadas. Resolva as duplicidades antes de criar o índice.'
      );
    }

    await client.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS
      uq_historico_doses_agendamento_horario
      ON historico_doses (
        agendamento_id,
        data_horario_previsto
      );
    `);

    await client.query('COMMIT');

    return res.json({
      sucesso: true,
      mensagem:
        'Migração concluída: notificações, token push, histórico de ocorrências, controle de estoque e estados de liberação conferidos.'
    });
  } catch (erro) {
    if (client) {
      try {
        await client.query('ROLLBACK');
      } catch (erroRollback) {
        console.error(
          'Erro no rollback:',
          erroRollback.message
        );
      }
    }

    console.error('Erro na migração:', erro.message);

    return res.status(500).json({
      sucesso: false,
      mensagem: erro.message
    });
  } finally {
    if (client) {
      client.release();
    }
  }
});

module.exports = router;
