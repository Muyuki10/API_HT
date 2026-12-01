const db = require('../../db/db'); // Ajuste o caminho para a sua conexão com o banco (db.js)

const modelMedicamentos = {
 
  // OPERAÇÕES DE MEDICAMENTOS (COMPARTIMENTOS)
 

  // 1. Cadastrar Medicamento no Compartimento
  async criarMedicamento(dados) {
    const {
      dispenser_id,
      nome_medicamento,
      dosagem,
      compartimento_num,
      quantidade_estoque,
      estoque_minimo_alerta
    } = dados;

    const queryText = `
      INSERT INTO medicamentos (dispenser_id, nome_medicamento, dosagem, compartimento_num, quantidade_estoque, estoque_minimo_alerta)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING *;
    `;
    const values = [
      dispenser_id,
      nome_medicamento,
      dosagem,
      compartimento_num,
      quantidade_estoque,
      estoque_minimo_alerta
    ];

    const { rows } = await db.query(queryText, values);
    return rows[0];
  },

  // 2. verificar se o compartimento já está em uso no mesmo dispenser
  async buscarPorCompartimento(dispenser_id, compartimento_num) {
    const queryText = `
      SELECT * FROM medicamentos 
      WHERE dispenser_id = $1 AND compartimento_num = $2;
    `;
    const { rows } = await db.query(queryText, [dispenser_id, compartimento_num]);
    return rows[0];
  },

  // 3. listar Medicamentos por Dispenser
  async listarPorDispenser(dispenser_id) {
    const queryText = `
      SELECT * FROM medicamentos 
      WHERE dispenser_id = $1 
      ORDER BY compartimento_num ASC;
    `;
    const { rows } = await db.query(queryText, [dispenser_id]);
    return rows;
  },

  // 4. atualizar Dados / estoque do Medicamento
  async atualizarMedicamento(id, dados) {
    const { nome_medicamento, dosagem, quantidade_estoque, estoque_minimo_alerta } = dados;

    const queryText = `
      UPDATE medicamentos
      SET nome_medicamento = COALESCE($1, nome_medicamento),
          dosagem = COALESCE($2, dosagem),
          quantidade_estoque = COALESCE($3, quantidade_estoque),
          estoque_minimo_alerta = COALESCE($4, estoque_minimo_alerta)
      WHERE id = $5
      RETURNING *;
    `;
    const values = [nome_medicamento, dosagem, quantidade_estoque, estoque_minimo_alerta, id];

    const { rows } = await db.query(queryText, values);
    return rows[0];
  },

  // 5. deletar Medicamento
  async deletarMedicamento(id) {
    const queryText = `
      DELETE FROM medicamentos WHERE id = $1 RETURNING id;
    `;
    const { rows } = await db.query(queryText, [id]);
    return rows.length > 0;
  },

 
  // OPERAÇÕES DE AGENDAMENTOS (HORÁRIOS)
 

  // 6. criar Agendamento de Horário
  async criarAgendamento(dados) {
    const { medicamento_id, horario_programado, dias_semana } = dados;

    const queryText = `
      INSERT INTO agendamentos (medicamento_id, horario_programado, dias_semana)
      VALUES ($1, $2, $3)
      RETURNING *;
    `;
    const values = [medicamento_id, horario_programado, dias_semana];

    const { rows } = await db.query(queryText, values);
    return rows[0];
  },

  // 7. listar Agendamentos de um Medicamento
  async listarAgendamentos(medicamento_id) {
    const queryText = `
      SELECT * FROM agendamentos 
      WHERE medicamento_id = $1 
      ORDER BY horario_programado ASC;
    `;
    const { rows } = await db.query(queryText, [medicamento_id]);
    return rows;
  },

  // 8. atualizar Agendamento (Horário, Dias da semana ou status ativo)
  async atualizarAgendamento(id, dados) {
    const { horario_programado, dias_semana, ativo } = dados;

    const queryText = `
      UPDATE agendamentos
      SET horario_programado = COALESCE($1, horario_programado),
          dias_semana = COALESCE($2, dias_semana),
          ativo = COALESCE($3, ativo)
      WHERE id = $4
      RETURNING *;
    `;
    const values = [horario_programado, dias_semana, ativo, id];

    const { rows } = await db.query(queryText, values);
    return rows[0];
  },

  // 9. deletar Agendamento
  async deletarAgendamento(id) {
    const queryText = `
      DELETE FROM agendamentos WHERE id = $1 RETURNING id;
    `;
    const { rows } = await db.query(queryText, [id]);
    return rows.length > 0;
  },

  
  // 10. descontar uma unidade após a liberação confirmada
  async descontarEstoque(id) {
    const queryText = `
      UPDATE medicamentos
      SET quantidade_estoque = quantidade_estoque - 1
      WHERE id = $1
        AND quantidade_estoque > 0
      RETURNING id, quantidade_estoque;
    `;

    const { rows } = await db.query(queryText, [id]);

    if (rows.length === 0) {
      return null;
    }

    return rows[0];
  },

  // 11. adicionar unidades ao estoque
  async adicionarEstoque(id, quantidade) {
    const queryText = `
      UPDATE medicamentos
      SET quantidade_estoque = quantidade_estoque + $2
      WHERE id = $1
        AND $2 > 0
      RETURNING id, quantidade_estoque;
    `;

    const { rows } = await db.query(queryText, [id, quantidade]);

    if (rows.length === 0) {
      return null;
    }

    return rows[0];
  },

};

module.exports = modelMedicamentos;