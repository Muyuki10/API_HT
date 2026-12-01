
const modelDispenser = require('../model/model_dispenser');
const db = require('../../db/db');

const TIPOS_RESPONSAVEIS = ['responsavel', 'ambos'];


// FUNÇÕES AUXILIARES DE AUTORIZAÇÃO


// verifica se o usuário autenticado pode acessar os dados
// do próprio usuário ou de um dependente vinculado.

async function verificarAcessoUsuario(
  req,
  res,
  usuarioId,
  precisaEditar = false
) {
  const logadoId = Number(req.usuario?.id);
  const alvoId = Number(usuarioId);

  if (
    !Number.isInteger(logadoId) ||
    logadoId <= 0 ||
    !Number.isInteger(alvoId) ||
    alvoId <= 0
  ) {
    res.status(400).json({
      sucesso: false,
      mensagem: 'ID de usuário inválido.'
    });
    return false;
  }

  // o usuário pode acessar os próprios dados.
  if (logadoId === alvoId) {
    return true;
  }

  // somente responsáveis podem acessar dependentes.
  if (!TIPOS_RESPONSAVEIS.includes(req.usuario?.tipo_usuario)) {
    res.status(403).json({
      sucesso: false,
      mensagem: 'Você não tem permissão para acessar este usuário.'
    });
    return false;
  }

  const resultado = await db.query(
    `
      SELECT pode_editar_horarios
      FROM responsaveis_dependentes
      WHERE responsavel_id = $1
        AND dependente_id = $2
      LIMIT 1;
    `,
    [logadoId, alvoId]
  );

  if (resultado.rows.length === 0) {
    res.status(403).json({
      sucesso: false,
      mensagem: 'Não existe vínculo autorizado com este usuário.'
    });
    return false;
  }

  if (
    precisaEditar &&
    resultado.rows[0].pode_editar_horarios !== true
  ) {
    res.status(403).json({
      sucesso: false,
      mensagem: 'Você não tem permissão para editar este dispenser.'
    });
    return false;
  }

  return true;
}


// descobre o proprietário de um dispenser.
async function buscarUsuarioDoDispenser(dispenserId) {
  const resultado = await db.query(
    `
      SELECT usuario_id
      FROM dispensers
      WHERE id = $1
      LIMIT 1;
    `,
    [dispenserId]
  );

  return resultado.rows[0]?.usuario_id ?? null;
}

// descobre o proprietário da dose por meio do histórico.
async function buscarUsuarioDaDose(historicoDoseId) {
  const resultado = await db.query(
    `
      SELECT d.usuario_id
      FROM historico_doses hd
      JOIN agendamentos a
        ON a.id = hd.agendamento_id
      JOIN medicamentos m
        ON m.id = a.medicamento_id
      JOIN dispensers d
        ON d.id = m.dispenser_id
      WHERE hd.id = $1
      LIMIT 1;
    `,
    [historicoDoseId]
  );

  return resultado.rows[0]?.usuario_id ?? null;
}


// CONTROLADOR DO DISPENSER


module.exports = {
  // 1. cadastrar dispenser
  async cadastrar(req, res) {
    try {
      const { usuario_id, codigo_qr, nome_dispenser } = req.body;

      if (!usuario_id || !codigo_qr) {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'Informe usuario_id e codigo_qr.'
        });
      }

      const autorizado = await verificarAcessoUsuario(
        req,
        res,
        usuario_id
      );

      if (!autorizado) return;

      const existente =
        await modelDispenser.buscarPorQrCode(codigo_qr);

      if (existente) {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'Este dispenser já está cadastrado.'
        });
      }

      const dispenser = await modelDispenser.criar({
        usuario_id: Number(usuario_id),
        codigo_qr,
        nome_dispenser: nome_dispenser || 'Meu Dispenser'
      });

      return res.status(201).json({
        sucesso: true,
        mensagem: 'Dispenser cadastrado com sucesso.',
        dispenser
      });
    } catch (erro) {
      console.error('Erro ao cadastrar dispenser:', erro);

      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro ao cadastrar dispenser.'
      });
    }
  },

  // 2. listar dispensers de um usuário
  async listarPorUsuario(req, res) {
    try {
      const usuario_id = Number(req.params.usuario_id);

      if (!Number.isInteger(usuario_id) || usuario_id <= 0) {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'ID de usuário inválido.'
        });
      }

      const autorizado = await verificarAcessoUsuario(
        req,
        res,
        usuario_id
      );

      if (!autorizado) return;

      const dispensers =
        await modelDispenser.listarPorUsuario(usuario_id);

      return res.status(200).json({ dispensers });
    } catch (erro) {
      console.error('Erro ao listar dispensers:', erro);

      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro ao buscar dispensers.'
      });
    }
  },

  // 3. atualizar dispenser
  async atualizar(req, res) {
    try {
      const { id } = req.params;
      const { nome_dispenser } = req.body;

      if (
        !Number.isInteger(Number(id)) ||
        Number(id) <= 0
      ) {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'ID de dispenser inválido.'
        });
      }

      if (
        typeof nome_dispenser !== 'string' ||
        !nome_dispenser.trim()
      ) {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'Informe um nome válido para o dispenser.'
        });
      }

      const usuarioId = await buscarUsuarioDoDispenser(id);

      if (usuarioId === null) {
        return res.status(404).json({
          sucesso: false,
          mensagem: 'Dispenser não encontrado.'
        });
      }

      const autorizado = await verificarAcessoUsuario(
        req,
        res,
        usuarioId,
        true
      );

      if (!autorizado) return;

      const dispenser = await modelDispenser.atualizar(id, {
        nome_dispenser: nome_dispenser.trim()
      });

      if (!dispenser) {
        return res.status(404).json({
          sucesso: false,
          mensagem: 'Dispenser não encontrado.'
        });
      }

      return res.status(200).json({
        sucesso: true,
        mensagem: 'Dispenser atualizado.',
        dispenser
      });
    } catch (erro) {
      console.error('Erro ao atualizar dispenser:', erro);

      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro ao atualizar dispenser.'
      });
    }
  },

  // 4. excluir dispenser
  async deletar(req, res) {
    try {
      const { id } = req.params;

      if (
        !Number.isInteger(Number(id)) ||
        Number(id) <= 0
      ) {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'ID de dispenser inválido.'
        });
      }

      const usuarioId = await buscarUsuarioDoDispenser(id);

      if (usuarioId === null) {
        return res.status(404).json({
          sucesso: false,
          mensagem: 'Dispenser não encontrado.'
        });
      }

      const autorizado = await verificarAcessoUsuario(
        req,
        res,
        usuarioId,
        true
      );

      if (!autorizado) return;

      const deletado = await modelDispenser.deletar(id);

      if (!deletado) {
        return res.status(404).json({
          sucesso: false,
          mensagem: 'Dispenser não encontrado.'
        });
      }

      return res.status(200).json({
        sucesso: true,
        mensagem: 'Dispenser removido.'
      });
    } catch (erro) {
      console.error('Erro ao excluir dispenser:', erro);

      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro ao excluir dispenser.'
      });
    }
  },

  // 5. ping do ESP32
  // mantido para compatibilidade com o firmware atual.
  async pingESP32(req, res) {
    try {
      const { codigo_qr, status_bateria } = req.body;

      if (!codigo_qr) {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'codigo_qr é obrigatório.'
        });
      }

      const dispenser = await modelDispenser.atualizarPing(
        codigo_qr,
        status_bateria
      );

      if (!dispenser) {
        return res.status(404).json({
          sucesso: false,
          mensagem: 'Dispenser não encontrado.'
        });
      }

      return res.status(200).json({
        sucesso: true,
        mensagem: 'Ping recebido.',
        status: 'online'
      });
    } catch (erro) {
      console.error('Erro no ping:', erro);

      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro no ping do ESP32.'
      });
    }
  },

  // 6. consultar agendamentos do ESP32
  async consultarAgendamentos(req, res) {
    try {
      const { codigo_qr } = req.params;

      if (!codigo_qr) {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'Código QR obrigatório.'
        });
      }

      const agendamentos =
        await modelDispenser.buscarAgendamentosPendentes(codigo_qr);

      return res.status(200).json({ agendamentos });
    } catch (erro) {
      console.error('Erro ao consultar agendamentos:', erro);

      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro ao consultar agendamentos.'
      });
    }
  },

  // 7. autorizar a dose antes de acionar o motor
  async autorizarDose(req, res) {
    try {
      const agendamento_id = Number(req.body.agendamento_id);

      if (
        !Number.isInteger(agendamento_id) ||
        agendamento_id <= 0
      ) {
        return res.status(400).json({
          sucesso: false,
          autorizada: false,
          mensagem: 'Informe um agendamento válido.'
        });
      }

      const resultado = await modelDispenser.autorizarDose(
        agendamento_id,
        new Date().toISOString()
      );

      if (!resultado) {
        return res.status(404).json({
          sucesso: false,
          autorizada: false,
          mensagem: 'Agendamento inexistente ou indisponível.'
        });
      }

      if (resultado.sem_estoque === true) {
        return res.status(409).json({
          sucesso: false,
          autorizada: false,
          sem_estoque: true,
          mensagem:
            'Não há estoque disponível para esta dose. O motor não deve ser acionado.',
          dose: resultado
        });
      }

      if (resultado.autorizada !== true) {
        return res.status(409).json({
          sucesso: false,
          autorizada: false,
          mensagem:
            resultado.mensagem ||
            'Dose não autorizada. Pode já ter sido processada ou estar em andamento.',
          status_liberacao: resultado.status_liberacao || null
        });
      }

      const historico_dose_id = Number(
        resultado.historico_dose_id || resultado.id
      );

      if (
        !Number.isInteger(historico_dose_id) ||
        historico_dose_id <= 0
      ) {
        console.error(
          'O model autorizou uma dose sem retornar um ID válido.'
        );

        return res.status(500).json({
          sucesso: false,
          autorizada: false,
          mensagem:
            'A API não retornou um identificador de dose válido.'
        });
      }

      return res.status(200).json({
        sucesso: true,
        autorizada: true,
        historico_dose_id,
        status_liberacao: 'em_andamento',
        mensagem: 'Dose autorizada. O motor pode iniciar o ciclo.'
      });
    } catch (erro) {
      console.error('Erro ao autorizar dose:', erro);

      return res.status(500).json({
        sucesso: false,
        autorizada: false,
        mensagem: 'Erro interno ao autorizar a dose.'
      });
    }
  },

  // 8. registrar resultado após o ciclo do motor
  async registrarResultadoLiberacao(req, res) {
    try {
      const historico_dose_id =
        Number(req.body.historico_dose_id);

      const { resultado, erro: mensagemErro } = req.body;

      if (
        !Number.isInteger(historico_dose_id) ||
        historico_dose_id <= 0
      ) {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'Informe um ID de histórico de dose válido.'
        });
      }

      if (!['confirmada', 'falha'].includes(resultado)) {
        return res.status(400).json({
          sucesso: false,
          mensagem:
            'O resultado deve ser "confirmada" ou "falha".'
        });
      }

      if (
        mensagemErro !== undefined &&
        typeof mensagemErro !== 'string'
      ) {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'O campo erro deve ser um texto.'
        });
      }

      const dose =
        await modelDispenser.registrarResultadoLiberacao(
          historico_dose_id,
          resultado,
          mensagemErro || null
        );

      if (!dose) {
        return res.status(409).json({
          sucesso: false,
          mensagem:
            'Resultado não registrado: dose inexistente, não autorizada ou já finalizada.'
        });
      }

      return res.status(200).json({
        sucesso: true,
        mensagem: resultado === 'confirmada'
          ? 'Ciclo do motor registrado como concluído.'
          : 'Falha no ciclo do motor registrada.',
        dose
      });
    } catch (erro) {
      console.error(
        'Erro ao registrar resultado da liberação:',
        erro
      );

      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro ao registrar o resultado da liberação.'
      });
    }
  },

  // 9. rota antiga: registrar liberação
  // mantida para compatibilidade com o firmware legado.
  async registrarLiberacao(req, res) {
    try {
      const agendamento_id = Number(req.body.agendamento_id);

      if (
        !Number.isInteger(agendamento_id) ||
        agendamento_id <= 0
      ) {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'Informe um agendamento válido.'
        });
      }

      const dadosAgendamento =
        await modelDispenser.buscarDadosDoAgendamento(agendamento_id);

      if (!dadosAgendamento) {
        return res.status(404).json({
          sucesso: false,
          mensagem: 'Agendamento não encontrado.'
        });
      }

      const dose = await modelDispenser.registrarLiberacaoDose(
        agendamento_id,
        new Date().toISOString()
      );

      if (!dose) {
        return res.status(409).json({
          sucesso: false,
          mensagem:
            'A dose não foi registrada. Verifique se o agendamento está ativo e se o horário programado já chegou.'
        });
      }

      if (dose.sem_estoque) {
        return res.status(409).json({
          sucesso: false,
          sem_estoque: true,
          contabilizacao_processada:
            dose.contabilizacao_processada === true,
          mensagem:
            'Não havia estoque disponível. A dose não deve ser liberada.',
          dose,
          quantidade_estoque: dose.quantidade_estoque_atual
        });
      }

      if (dose.status !== 'pendente') {
        return res.status(200).json({
          sucesso: true,
          mensagem: 'Esta dose já foi finalizada.',
          dose
        });
      }

      return res.status(
        dose.desconto_realizado_agora ? 201 : 200
      ).json({
        sucesso: true,
        mensagem: dose.desconto_realizado_agora
          ? 'Dose registrada e estoque contabilizado.'
          : 'Dose já registrada anteriormente.',
        dose,
        desconto_realizado_agora: dose.desconto_realizado_agora,
        quantidade_estoque: dose.quantidade_estoque_atual
      });
    } catch (erro) {
      console.error('Erro ao registrar liberação:', erro);

      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro ao registrar a liberação da dose.'
      });
    }
  },

  // 10. confirmar dose tomada pelo aplicativo
  async confirmarDoseTomada(req, res) {
    try {
      const historico_dose_id =
        Number(req.body.historico_dose_id);

      if (
        !Number.isInteger(historico_dose_id) ||
        historico_dose_id <= 0
      ) {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'Informe um ID de dose válido.'
        });
      }

      const usuarioId = await buscarUsuarioDaDose(
        historico_dose_id
      );

      if (usuarioId === null) {
        return res.status(404).json({
          sucesso: false,
          mensagem: 'Dose não encontrada.'
        });
      }

      const autorizado = await verificarAcessoUsuario(
        req,
        res,
        usuarioId
      );

      if (!autorizado) return;

      const dose = await modelDispenser.confirmarDoseTomada(
        historico_dose_id
      );

      if (!dose) {
        return res.status(404).json({
          sucesso: false,
          mensagem: 'Dose não encontrada ou já confirmada.'
        });
      }

      return res.status(200).json({
        sucesso: true,
        mensagem: 'Dose confirmada como tomada.',
        dose
      });
    } catch (erro) {
      console.error('Erro ao confirmar dose:', erro);

      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro ao confirmar a dose.'
      });
    }
  },

  // 11. listar doses pendentes
  async listarDosesPendentes(req, res) {
    try {
      const usuario_id = Number(req.params.usuario_id);

      if (!Number.isInteger(usuario_id) || usuario_id <= 0) {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'Informe um ID de usuário válido.'
        });
      }

      const autorizado = await verificarAcessoUsuario(
        req,
        res,
        usuario_id
      );

      if (!autorizado) return;

      const doses =
        await modelDispenser.listarDosesPendentes(usuario_id);

      return res.status(200).json({
        sucesso: true,
        doses
      });
    } catch (erro) {
      console.error('Erro ao listar doses pendentes:', erro);

      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro ao consultar doses pendentes.'
      });
    }
  },

  // 12. registrar histórico legado
  async confirmarDose(req, res) {
    try {
      const { agendamento_id, status } = req.body;

      if (
        !Number.isInteger(Number(agendamento_id)) ||
        Number(agendamento_id) <= 0 ||
        !['pendente', 'tomado'].includes(status)
      ) {
        return res.status(400).json({
          sucesso: false,
          mensagem:
            'Informe um agendamento válido e um status permitido.'
        });
      }

      const log = await modelDispenser.registrarHistoricoDose(
        Number(agendamento_id),
        status
      );

      return res.status(201).json({
        sucesso: true,
        mensagem: 'Histórico registrado.',
        log
      });
    } catch (erro) {
      console.error('Erro ao registrar histórico:', erro);

      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro ao registrar histórico.'
      });
    }
  }
};
