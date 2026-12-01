
const db = require('../../db/db');

const modelUsuarios = {

  // CONSULTAS DE PERFIL


  async buscarPorId(id) {
    const queryText = `
      SELECT id, nome, cpf, email, telefone, tipo_usuario, criado_em
      FROM usuarios
      WHERE id = $1;
    `;
    const { rows } = await db.query(queryText, [id]);
    return rows[0];
  },

  async atualizarPerfil(id, dados) {
    const { nome, telefone } = dados;

    const queryText = `
      UPDATE usuarios
      SET nome = COALESCE($1, nome),
          telefone = COALESCE($2, telefone)
      WHERE id = $3
      RETURNING id, nome, email, telefone, tipo_usuario, criado_em;
    `;

    const { rows } = await db.query(queryText, [nome, telefone, id]);
    return rows[0];
  },


  // FICHA MÉDICA


  async buscarFichaMedica(usuario_id) {
    const queryText = `
      SELECT *
      FROM fichas_medicas
      WHERE usuario_id = $1;
    `;

    const { rows } = await db.query(queryText, [usuario_id]);
    return rows[0];
  },

  async salvarFichaMedica(usuario_id, dados) {
    const {
      capacidade,
      data_nascimento,
      nome_completo,
      altura,
      problemas_saude,
      sexo,
      hormonios
    } = dados;

    const queryText = `
      INSERT INTO fichas_medicas (
        usuario_id,
        capacidade,
        data_nascimento,
        nome_completo,
        altura,
        problemas_saude,
        sexo,
        hormonios
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (usuario_id)
      DO UPDATE SET
        capacidade = COALESCE(EXCLUDED.capacidade, fichas_medicas.capacidade),
        data_nascimento = COALESCE(EXCLUDED.data_nascimento, fichas_medicas.data_nascimento),
        nome_completo = COALESCE(EXCLUDED.nome_completo, fichas_medicas.nome_completo),
        altura = COALESCE(EXCLUDED.altura, fichas_medicas.altura),
        problemas_saude = COALESCE(EXCLUDED.problemas_saude, fichas_medicas.problemas_saude),
        sexo = COALESCE(EXCLUDED.sexo, fichas_medicas.sexo),
        hormonios = COALESCE(EXCLUDED.hormonios, fichas_medicas.hormonios),
        atualizado_em = CURRENT_TIMESTAMP
      RETURNING *;
    `;

    const values = [
      usuario_id,
      capacidade,
      data_nascimento,
      nome_completo,
      altura,
      problemas_saude,
      sexo,
      hormonios
    ];

    const { rows } = await db.query(queryText, values);
    return rows[0];
  },


  // DEPENDENTES DO RESPONSÁVEL


  async listarDependentes(responsavel_id) {
    const queryText = `
      SELECT
        rd.id AS vinculo_id,
        rd.apelido,
        rd.nivel_responsavel,
        rd.pode_editar_horarios,
        u.id AS dependente_id,
        u.nome,
        u.email,
        u.telefone,
        u.tipo_usuario,
        fm.capacidade,
        fm.problemas_saude,
        fm.data_nascimento
      FROM responsaveis_dependentes rd
      INNER JOIN usuarios u
        ON rd.dependente_id = u.id
      LEFT JOIN fichas_medicas fm
        ON u.id = fm.usuario_id
      WHERE rd.responsavel_id = $1
      ORDER BY u.nome;
    `;

    const { rows } = await db.query(queryText, [responsavel_id]);
    return rows;
  },

  // atualiza o apelido apenas do vínculo informado.
  // a autorização do responsável deve ser validada no controller.
  async atualizarApelidoDependente(vinculo_id, apelido) {
    const queryText = `
      UPDATE responsaveis_dependentes
      SET apelido = $2
      WHERE id = $1
      RETURNING id AS vinculo_id, apelido;
    `;

    const { rows } = await db.query(queryText, [
      vinculo_id,
      apelido
    ]);

    return rows[0] || null;
  },

  async vincularDependente(dados) {
    const {
      responsavel_id,
      dependente_id,
      nivel_responsavel,
      pode_editar_horarios
    } = dados;

    const queryText = `
      INSERT INTO responsaveis_dependentes (
        responsavel_id,
        dependente_id,
        nivel_responsavel,
        pode_editar_horarios
      )
      VALUES ($1, $2, COALESCE($3, 'principal'), COALESCE($4, true))
      RETURNING *;
    `;

    const values = [
      responsavel_id,
      dependente_id,
      nivel_responsavel,
      pode_editar_horarios
    ];

    const { rows } = await db.query(queryText, values);
    return rows[0];
  },

  async desvincularDependente(vinculo_id) {
    const queryText = `
      DELETE FROM responsaveis_dependentes
      WHERE id = $1
      RETURNING id;
    `;

    const { rows } = await db.query(queryText, [vinculo_id]);
    return rows.length > 0;
  },


  // HISTÓRICO DE DOSES


  async buscarHistoricoDoses(usuario_id) {
    const queryText = `
      SELECT
        hd.id AS historico_id,
        hd.data_horario_previsto,
        hd.data_horario_retirado,
        hd.status,
        m.nome_medicamento,
        m.dosagem,
        m.compartimento_num,
        m.quantidade_estoque AS estoque_disponivel
      FROM historico_doses hd
      INNER JOIN agendamentos a
        ON hd.agendamento_id = a.id
      INNER JOIN medicamentos m
        ON a.medicamento_id = m.id
      INNER JOIN dispensers d
        ON m.dispenser_id = d.id
      WHERE d.usuario_id = $1
      ORDER BY hd.data_horario_previsto DESC;
    `;

    const { rows } = await db.query(queryText, [usuario_id]);
    return rows;
  }
};

module.exports = modelUsuarios;
