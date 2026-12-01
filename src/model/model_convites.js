
const crypto = require('crypto');
const db = require('../../db/db');

const modelConvites = {
  async criar(dependenteId) {
    const codigo = crypto.randomBytes(4).toString('hex').toUpperCase();

    const codigoHash = crypto
      .createHash('sha256')
      .update(codigo)
      .digest('hex');

    // o PostgreSQL calcula a expiração no próprio relógio,
    // evitando diferenças de fuso horário entre Node.js e banco.
    const resultado = await db.query(
      `INSERT INTO convites_dependentes
        (dependente_id, codigo_hash, criado_em, expira_em)
       VALUES (
         $1,
         $2,
         LOCALTIMESTAMP,
         LOCALTIMESTAMP + INTERVAL '15 minutes'
       )
       RETURNING expira_em`,
      [dependenteId, codigoHash]
    );

    return {
      codigo,
      expira_em: resultado.rows[0].expira_em
    };
  }
};

module.exports = modelConvites;
