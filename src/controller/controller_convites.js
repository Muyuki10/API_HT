
const crypto = require('crypto');
const db = require('../../db/db');
const modelConvites = require('../model/model_convites');

module.exports = {
  // o dependente gera um código para compartilhar com o responsável.
  async gerar(req, res) {
    try {
      const dependenteId = req.usuario.id;

      if (!['paciente', 'ambos'].includes(req.usuario.tipo_usuario)) {
        return res.status(403).json({
          sucesso: false,
          mensagem: 'Esta conta não pode gerar convites de dependente.'
        });
      }

      const convite = await modelConvites.criar(dependenteId);

      return res.status(201).json({
        sucesso: true,
        mensagem: 'Convite criado. Compartilhe o código com seu responsável.',
        codigo: convite.codigo,
        expira_em: convite.expira_em
      });
    } catch (erro) {
      console.error('Erro ao gerar convite:', erro);

      return res.status(500).json({
        sucesso: false,
        mensagem: 'Não foi possível gerar o convite.'
      });
    }
  },

  // o responsável usa o código para vincular o dependente à própria conta.
  async utilizar(req, res) {
    const conexao = await db.connect();

    try {
      const responsavelId = req.usuario.id;
      const { codigo } = req.body;

      if (!codigo || typeof codigo !== 'string') {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'Informe o código do convite.'
        });
      }

      if (!['responsavel', 'ambos'].includes(req.usuario.tipo_usuario)) {
        return res.status(403).json({
          sucesso: false,
          mensagem: 'Somente uma conta de responsável pode utilizar convites.'
        });
      }

      const codigoHash = crypto
        .createHash('sha256')
        .update(codigo.trim().toUpperCase())
        .digest('hex');

      await conexao.query('BEGIN');

      const resultado = await conexao.query(
        `SELECT id, dependente_id
         FROM convites_dependentes
         WHERE codigo_hash = $1
           AND utilizado_em IS NULL
           AND expira_em > CURRENT_TIMESTAMP
         FOR UPDATE`,
        [codigoHash]
      );

      if (resultado.rows.length === 0) {
        await conexao.query('ROLLBACK');

        return res.status(400).json({
          sucesso: false,
          mensagem: 'Convite inválido, expirado ou já utilizado.'
        });
      }

      const convite = resultado.rows[0];
      const dependenteId = convite.dependente_id;

      if (Number(dependenteId) === Number(responsavelId)) {
        await conexao.query('ROLLBACK');

        return res.status(400).json({
          sucesso: false,
          mensagem: 'Você não pode vincular sua conta a si mesmo.'
        });
      }

      const dependenteResult = await conexao.query(
        'SELECT id, tipo_usuario FROM usuarios WHERE id = $1',
        [dependenteId]
      );

      if (
        dependenteResult.rows.length === 0 ||
        !['paciente', 'ambos'].includes(
          dependenteResult.rows[0].tipo_usuario
        )
      ) {
        await conexao.query('ROLLBACK');

        return res.status(400).json({
          sucesso: false,
          mensagem: 'A conta do dependente não é válida.'
        });
      }

      await conexao.query(
        `INSERT INTO responsaveis_dependentes
          (responsavel_id, dependente_id, nivel_responsavel, pode_editar_horarios)
         VALUES ($1, $2, 'principal', TRUE)
         ON CONFLICT DO NOTHING`,
        [responsavelId, dependenteId]
      );

      await conexao.query(
        `UPDATE convites_dependentes
         SET utilizado_em = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [convite.id]
      );

      await conexao.query('COMMIT');

      return res.status(200).json({
        sucesso: true,
        mensagem: 'Dependente vinculado com sucesso!',
        dependente_id: dependenteId
      });
    } catch (erro) {
      try {
        await conexao.query('ROLLBACK');
      } catch (_) {}

      console.error('Erro ao utilizar convite:', erro);

      return res.status(500).json({
        sucesso: false,
        mensagem: 'Não foi possível utilizar o convite.'
      });
    } finally {
      conexao.release();
    }
  }
};
