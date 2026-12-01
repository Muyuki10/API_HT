
const db = require('./db/db');

async function prepararNotificacoesResponsaveis() {
  const client = await db.connect();

  try {
    await client.query('BEGIN');

    // Permite uma notificação da mesma dose para usuários diferentes.
    // Mantém a proteção contra duplicatas para cada usuário.
    await client.query(`
      DROP INDEX IF EXISTS uq_notificacao_dose_tipo;

      CREATE UNIQUE INDEX uq_notificacao_usuario_dose_tipo
      ON notificacoes (usuario_id, historico_dose_id, tipo)
      WHERE historico_dose_id IS NOT NULL;
    `);

    // Guarda o resultado do envio para cada destinatário.
    await client.query(`
      CREATE TABLE IF NOT EXISTS entregas_notificacoes (
        id BIGSERIAL PRIMARY KEY,
        ocorrencia_id BIGINT NOT NULL
          REFERENCES ocorrencias_notificacoes(id) ON DELETE CASCADE,
        usuario_id INTEGER NOT NULL
          REFERENCES usuarios(id) ON DELETE CASCADE,
        notificacao_id INTEGER
          REFERENCES notificacoes(id) ON DELETE SET NULL,
        status_envio VARCHAR(30) NOT NULL DEFAULT 'pendente',
        expo_ticket_id TEXT,
        erro TEXT,
        criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT uq_entrega_ocorrencia_usuario
          UNIQUE (ocorrencia_id, usuario_id)
      );
    `);

    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_entregas_usuario_data
      ON entregas_notificacoes (usuario_id, criado_em DESC);
    `);

    await client.query('COMMIT');

    console.log('Índice de notificações atualizado.');
    console.log('Tabela entregas_notificacoes criada ou já existente.');
    console.log('Preparação concluída!');
  } catch (erro) {
    await client.query('ROLLBACK');
    console.error('Erro ao preparar notificações:', erro.message);
    process.exitCode = 1;
  } finally {
    client.release();

    if (typeof db.end === 'function') {
      await db.end();
    }
  }
}

prepararNotificacoesResponsaveis();
