const db = require('../../db/db'); 
const bcrypt = require('bcrypt');

const modelAuth = {
  // 1. cadastro Inicial de Usuário (Paciente ou Responsável)
  async criarUsuario(dados) {
    const { nome, cpf, email, senha, telefone, tipo_usuario } = dados;
    const saltRounds = 10;
    const senhaHash = await bcrypt.hash(senha, saltRounds);

    const queryText = `
      INSERT INTO usuarios (nome, cpf, email, senha_hash, telefone, tipo_usuario)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING id, nome, cpf, email, telefone, tipo_usuario, criado_em;
    `;
    
    // define 'paciente' como padrão se tipo_usuario não for enviado
    const tipo = tipo_usuario || 'paciente';
    const values = [nome, cpf, email, senhaHash, telefone || null, tipo];
    
    const { rows } = await db.query(queryText, values);
    return rows[0];
  },

  // 2. vincular Responsável a um Dependente/Paciente na tabela responsaveis_dependentes
  async vincularResponsavel(responsavel_id, dependente_id, nivel = 'principal', pode_editar = true) {
    const queryText = `
      INSERT INTO responsaveis_dependentes (responsavel_id, dependente_id, nivel_responsavel, pode_editar_horarios)
      VALUES ($1, $2, $3, $4)
      RETURNING *;
    `;
    const values = [responsavel_id, dependente_id, nivel, pode_editar];
    const { rows } = await db.query(queryText, values);
    return rows[0];
  },

  // 3. buscar Usuário por E-mail para Login
  async buscarPorEmail(email) {
    const queryText = `
      SELECT id, nome, email, senha_hash, tipo_usuario 
      FROM usuarios 
      WHERE email = $1;
    `;
    const { rows } = await db.query(queryText, [email]);
    return rows[0];
  }
};

module.exports = modelAuth;