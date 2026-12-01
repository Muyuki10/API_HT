
const modelMedicamentos = require('../model/model_medicamentos');
const db = require('../../db/db');

const TIPOS_RESPONSAVEIS = ['responsavel', 'ambos'];


// VERIFICAR ACESSO AO DISPENSER


async function verificarAcessoDispenser(
  req,
  res,
  dispenserId,
  precisaEditar = false
) {
  const usuarioId = Number(req.usuario?.id);
  const dispenserNumero = Number(dispenserId);

  if (
    !Number.isInteger(usuarioId) ||
    usuarioId <= 0 ||
    !Number.isInteger(dispenserNumero) ||
    dispenserNumero <= 0
  ) {
    res.status(400).json({
      sucesso: false,
      mensagem: 'Usuário ou dispenser inválido.'
    });
    return false;
  }

  const resultado = await db.query(
    `SELECT
       d.id,
       d.usuario_id,
       u.tipo_usuario AS tipo_dono,
       rd.responsavel_id,
       rd.pode_editar_horarios
     FROM dispensers d
     JOIN usuarios u ON u.id = d.usuario_id
     LEFT JOIN responsaveis_dependentes rd
       ON rd.dependente_id = d.usuario_id
       AND rd.responsavel_id = $2
     WHERE d.id = $1
     LIMIT 1`,
    [dispenserNumero, usuarioId]
  );

  if (resultado.rows.length === 0) {
    res.status(404).json({
      sucesso: false,
      mensagem: 'Dispenser não encontrado.'
    });
    return false;
  }

  const dispenser = resultado.rows[0];
  const ehDono = Number(dispenser.usuario_id) === usuarioId;
  const ehResponsavel = TIPOS_RESPONSAVEIS.includes(
    req.usuario.tipo_usuario
  );
  const vinculado = dispenser.responsavel_id !== null;
  const donoPodeSerGerenciado = ['paciente', 'ambos'].includes(
    dispenser.tipo_dono
  );

  // O proprietário pode consultar seu próprio dispenser.
  // O responsável pode consultar o dispenser do dependente vinculado.
  if (!ehDono && !(ehResponsavel && vinculado)) {
    res.status(403).json({
      sucesso: false,
      mensagem: 'Você não tem acesso a este dispenser.'
    });
    return false;
  }

  if (precisaEditar) {
    if (!ehResponsavel) {
      res.status(403).json({
        sucesso: false,
        mensagem: 'Somente responsáveis podem alterar medicamentos e horários.'
      });
      return false;
    }

    if (ehDono && !donoPodeSerGerenciado) {
      res.status(403).json({
        sucesso: false,
        mensagem: 'Esta conta não pode gerenciar medicamentos.'
      });
      return false;
    }

    if (
      !ehDono &&
      dispenser.pode_editar_horarios !== true
    ) {
      res.status(403).json({
        sucesso: false,
        mensagem: 'Você não tem permissão para editar este dispenser.'
      });
      return false;
    }
  }

  return true;
}


// BUSCAR DISPENSER DE UM MEDICAMENTO


async function obterDispenserDoMedicamento(medicamentoId) {
  const resultado = await db.query(
    `SELECT dispenser_id
     FROM medicamentos
     WHERE id = $1`,
    [medicamentoId]
  );

  return resultado.rows[0]?.dispenser_id ?? null;
}


// BUSCAR DISPENSER DE UM AGENDAMENTO


async function obterDispenserDoAgendamento(agendamentoId) {
  const resultado = await db.query(
    `SELECT m.dispenser_id
     FROM agendamentos a
     JOIN medicamentos m ON m.id = a.medicamento_id
     WHERE a.id = $1`,
    [agendamentoId]
  );

  return resultado.rows[0]?.dispenser_id ?? null;
}


// CONTROLADOR DE MEDICAMENTOS


module.exports = {
  // 1. cadastrar medicamento
  async cadastrarMedicamento(req, res) {
    try {
      const {
        dispenser_id,
        nome_medicamento,
        dosagem,
        compartimento_num,
        quantidade_estoque,
        estoque_minimo_alerta
      } = req.body;

      if (
        !dispenser_id ||
        !nome_medicamento ||
        compartimento_num === undefined
      ) {
        return res.status(400).json({
          message: 'dispenser_id, nome_medicamento e compartimento_num são obrigatórios.'
        });
      }

      if (
        !Number.isInteger(Number(compartimento_num)) ||
        Number(compartimento_num) <= 0
      ) {
        return res.status(400).json({
          message: 'Informe um número de compartimento válido.'
        });
      }

      if (
        quantidade_estoque !== undefined &&
        (!Number.isInteger(Number(quantidade_estoque)) ||
          Number(quantidade_estoque) < 0)
      ) {
        return res.status(400).json({
          message: 'O estoque deve ser um número inteiro não negativo.'
        });
      }

      if (
        !await verificarAcessoDispenser(
          req,
          res,
          dispenser_id,
          true
        )
      ) {
        return;
      }

      const compartimentoOcupado =
        await modelMedicamentos.buscarPorCompartimento(
          dispenser_id,
          compartimento_num
        );

      if (compartimentoOcupado) {
        return res.status(400).json({
          message: `O compartimento ${compartimento_num} já está em uso neste dispenser.`
        });
      }

      const novoMedicamento =
        await modelMedicamentos.criarMedicamento({
          dispenser_id,
          nome_medicamento,
          dosagem,
          compartimento_num,
          quantidade_estoque: quantidade_estoque ?? 0,
          estoque_minimo_alerta: estoque_minimo_alerta ?? 5
        });

      return res.status(201).json({
        message: 'Medicamento cadastrado com sucesso!',
        medicamento: novoMedicamento
      });
    } catch (error) {
      console.error('Erro ao cadastrar medicamento:', error);

      return res.status(500).json({
        message: 'Erro ao cadastrar medicamento.'
      });
    }
  },

  // 2. listar medicamentos de um dispenser
  async listarPorDispenser(req, res) {
    try {
      const { dispenser_id } = req.params;

      if (
        !await verificarAcessoDispenser(
          req,
          res,
          dispenser_id
        )
      ) {
        return;
      }

      const medicamentos =
        await modelMedicamentos.listarPorDispenser(dispenser_id);

      return res.status(200).json({ medicamentos });
    } catch (error) {
      console.error('Erro ao buscar medicamentos:', error);

      return res.status(500).json({
        message: 'Erro ao buscar medicamentos.'
      });
    }
  },

  // 3. atualizar medicamento
  async atualizarMedicamento(req, res) {
    try {
      const { id } = req.params;

      const dispenserId =
        await obterDispenserDoMedicamento(id);

      if (dispenserId === null) {
        return res.status(404).json({
          message: 'Medicamento não encontrado.'
        });
      }

      if (
        !await verificarAcessoDispenser(
          req,
          res,
          dispenserId,
          true
        )
      ) {
        return;
      }

      const {
        nome_medicamento,
        dosagem,
        quantidade_estoque,
        estoque_minimo_alerta
      } = req.body;

      if (
        quantidade_estoque !== undefined &&
        (!Number.isInteger(Number(quantidade_estoque)) ||
          Number(quantidade_estoque) < 0)
      ) {
        return res.status(400).json({
          message: 'O estoque deve ser um número inteiro não negativo.'
        });
      }

      const medicamentoAtualizado =
        await modelMedicamentos.atualizarMedicamento(id, {
          nome_medicamento,
          dosagem,
          quantidade_estoque,
          estoque_minimo_alerta
        });

      if (!medicamentoAtualizado) {
        return res.status(404).json({
          message: 'Medicamento não encontrado.'
        });
      }

      return res.status(200).json({
        message: 'Medicamento atualizado com sucesso!',
        medicamento: medicamentoAtualizado
      });
    } catch (error) {
      console.error('Erro ao atualizar medicamento:', error);

      return res.status(500).json({
        message: 'Erro ao atualizar medicamento.'
      });
    }
  },

  // 4. excluir medicamento
  async deletarMedicamento(req, res) {
    try {
      const { id } = req.params;

      const dispenserId =
        await obterDispenserDoMedicamento(id);

      if (dispenserId === null) {
        return res.status(404).json({
          message: 'Medicamento não encontrado.'
        });
      }

      if (
        !await verificarAcessoDispenser(
          req,
          res,
          dispenserId,
          true
        )
      ) {
        return;
      }

      const deletado =
        await modelMedicamentos.deletarMedicamento(id);

      if (!deletado) {
        return res.status(404).json({
          message: 'Medicamento não encontrado.'
        });
      }

      return res.status(200).json({
        message: 'Medicamento removido com sucesso.'
      });
    } catch (error) {
      console.error('Erro ao excluir medicamento:', error);

      return res.status(500).json({
        message: 'Erro ao deletar medicamento.'
      });
    }
  },

  // 5. cadastrar horário
  async cadastrarAgendamento(req, res) {
    try {
      const {
        medicamento_id,
        horario_programado,
        dias_semana
      } = req.body;

      if (!medicamento_id || !horario_programado) {
        return res.status(400).json({
          message: 'medicamento_id e horario_programado são obrigatórios.'
        });
      }

      const dispenserId =
        await obterDispenserDoMedicamento(medicamento_id);

      if (dispenserId === null) {
        return res.status(404).json({
          message: 'Medicamento não encontrado.'
        });
      }

      if (
        !await verificarAcessoDispenser(
          req,
          res,
          dispenserId,
          true
        )
      ) {
        return;
      }

      const novoAgendamento =
        await modelMedicamentos.criarAgendamento({
          medicamento_id,
          horario_programado,
          dias_semana: dias_semana || '1,2,3,4,5,6,7'
        });

      return res.status(201).json({
        message: 'Agendamento criado com sucesso!',
        agendamento: novoAgendamento
      });
    } catch (error) {
      console.error('Erro ao cadastrar agendamento:', error);

      return res.status(500).json({
        message: 'Erro ao cadastrar agendamento.'
      });
    }
  },

  // 6. listar horários de um medicamento
  async listarAgendamentos(req, res) {
    try {
      const { medicamento_id } = req.params;

      const dispenserId =
        await obterDispenserDoMedicamento(medicamento_id);

      if (dispenserId === null) {
        return res.status(404).json({
          message: 'Medicamento não encontrado.'
        });
      }

      if (
        !await verificarAcessoDispenser(
          req,
          res,
          dispenserId
        )
      ) {
        return;
      }

      const agendamentos =
        await modelMedicamentos.listarAgendamentos(
          medicamento_id
        );

      return res.status(200).json({ agendamentos });
    } catch (error) {
      console.error('Erro ao buscar agendamentos:', error);

      return res.status(500).json({
        message: 'Erro ao buscar agendamentos.'
      });
    }
  },

  // 7. atualizar ou ativar/desativar horário
  async atualizarAgendamento(req, res) {
    try {
      const { id } = req.params;

      const dispenserId =
        await obterDispenserDoAgendamento(id);

      if (dispenserId === null) {
        return res.status(404).json({
          message: 'Agendamento não encontrado.'
        });
      }

      if (
        !await verificarAcessoDispenser(
          req,
          res,
          dispenserId,
          true
        )
      ) {
        return;
      }

      const {
        horario_programado,
        dias_semana,
        ativo
      } = req.body;

      const agendamentoAtualizado =
        await modelMedicamentos.atualizarAgendamento(id, {
          horario_programado,
          dias_semana,
          ativo
        });

      if (!agendamentoAtualizado) {
        return res.status(404).json({
          message: 'Agendamento não encontrado.'
        });
      }

      return res.status(200).json({
        message: 'Agendamento atualizado com sucesso!',
        agendamento: agendamentoAtualizado
      });
    } catch (error) {
      console.error('Erro ao atualizar agendamento:', error);

      return res.status(500).json({
        message: 'Erro ao atualizar agendamento.'
      });
    }
  },

  // 8. excluir horário
  async deletarAgendamento(req, res) {
    try {
      const { id } = req.params;

      const dispenserId =
        await obterDispenserDoAgendamento(id);

      if (dispenserId === null) {
        return res.status(404).json({
          message: 'Agendamento não encontrado.'
        });
      }

      if (
        !await verificarAcessoDispenser(
          req,
          res,
          dispenserId,
          true
        )
      ) {
        return;
      }

      const deletado =
        await modelMedicamentos.deletarAgendamento(id);

      if (!deletado) {
        return res.status(404).json({
          message: 'Agendamento não encontrado.'
        });
      }

      return res.status(200).json({
        message: 'Agendamento removido com sucesso.'
      });
    } catch (error) {
      console.error('Erro ao excluir agendamento:', error);

      return res.status(500).json({
        message: 'Erro ao deletar agendamento.'
      });
    }
  },

  // 9. adicionar unidades ao estoque
  async adicionarEstoque(req, res) {
    try {
      const { id } = req.params;
      const quantidade = Number(req.body.quantidade);

      const dispenserId =
        await obterDispenserDoMedicamento(id);

      if (dispenserId === null) {
        return res.status(404).json({
          message: 'Medicamento não encontrado.'
        });
      }

      if (
        !await verificarAcessoDispenser(
          req,
          res,
          dispenserId,
          true
        )
      ) {
        return;
      }

      if (
        !Number.isInteger(quantidade) ||
        quantidade <= 0
      ) {
        return res.status(400).json({
          message: 'Informe uma quantidade inteira maior que zero.'
        });
      }

      const medicamento =
        await modelMedicamentos.adicionarEstoque(id, quantidade);

      if (!medicamento) {
        return res.status(404).json({
          message: 'Medicamento não encontrado.'
        });
      }

      return res.status(200).json({
        message: 'Estoque atualizado com sucesso!',
        medicamento
      });
    } catch (error) {
      console.error('Erro ao adicionar estoque:', error);

      return res.status(500).json({
        message: 'Erro ao adicionar unidades ao estoque.'
      });
    }
  }
};
