
const modelUsuarios = require('../model/model_usuarios');
const db = require('../../db/db');

const TIPOS_RESPONSAVEIS = ['responsavel', 'ambos'];

module.exports = {
  async buscarPerfil(req, res) {
    try {
      const id = Number(req.params.id);
      const usuarioAutenticado = req.usuario;

      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'ID de usuário inválido.'
        });
      }

      if (id !== Number(usuarioAutenticado.id)) {
        const vinculo = await db.query(
          `SELECT 1
           FROM responsaveis_dependentes
           WHERE responsavel_id = $1 AND dependente_id = $2`,
          [usuarioAutenticado.id, id]
        );

        if (
          !TIPOS_RESPONSAVEIS.includes(usuarioAutenticado.tipo_usuario) ||
          vinculo.rows.length === 0
        ) {
          return res.status(403).json({
            sucesso: false,
            mensagem: 'Você não tem permissão para acessar este perfil.'
          });
        }
      }

      const usuario = await modelUsuarios.buscarPorId(id);

      if (!usuario) {
        return res.status(404).json({
          mensagem: 'Usuário não encontrado.'
        });
      }

      return res.status(200).json({ usuario });
    } catch (error) {
      console.error('Erro ao buscar perfil:', error);
      return res.status(500).json({
        mensagem: 'Erro ao buscar perfil.'
      });
    }
  },

  async atualizarPerfil(req, res) {
    try {
      const id = Number(req.params.id);

      if (id !== Number(req.usuario.id)) {
        return res.status(403).json({
          sucesso: false,
          mensagem: 'Você só pode atualizar seu próprio perfil.'
        });
      }

      const { nome, telefone } = req.body;

      const usuarioAtualizado = await modelUsuarios.atualizarPerfil(
        id,
        { nome, telefone }
      );

      if (!usuarioAtualizado) {
        return res.status(404).json({
          mensagem: 'Usuário não encontrado.'
        });
      }

      return res.status(200).json({
        mensagem: 'Perfil atualizado com sucesso!',
        usuario: usuarioAtualizado
      });
    } catch (error) {
      console.error('Erro ao atualizar perfil:', error);
      return res.status(500).json({
        mensagem: 'Erro ao atualizar perfil.'
      });
    }
  },

  async buscarDadosSaude(req, res) {
    try {
      const id = Number(req.params.usuario_id);

      if (id !== Number(req.usuario.id)) {
        const vinculo = await db.query(
          `SELECT 1 FROM responsaveis_dependentes
           WHERE responsavel_id = $1 AND dependente_id = $2`,
          [req.usuario.id, id]
        );

        if (
          !TIPOS_RESPONSAVEIS.includes(req.usuario.tipo_usuario) ||
          vinculo.rows.length === 0
        ) {
          return res.status(403).json({
            mensagem: 'Você não tem permissão para acessar esta ficha médica.'
          });
        }
      }

      const fichaMedica = await modelUsuarios.buscarFichaMedica(id);

      if (!fichaMedica) {
        return res.status(404).json({
          mensagem: 'Ficha médica não encontrada.'
        });
      }

      return res.status(200).json({ fichaMedica });
    } catch (error) {
      console.error('Erro ao buscar ficha médica:', error);
      return res.status(500).json({
        mensagem: 'Erro ao buscar ficha médica.'
      });
    }
  },

  async salvarDadosSaude(req, res) {
    try {
      const id = Number(req.params.usuario_id);

      if (id !== Number(req.usuario.id)) {
        const vinculo = await db.query(
          `SELECT 1 FROM responsaveis_dependentes
           WHERE responsavel_id = $1
             AND dependente_id = $2
             AND pode_editar_horarios = TRUE`,
          [req.usuario.id, id]
        );

        if (
          !TIPOS_RESPONSAVEIS.includes(req.usuario.tipo_usuario) ||
          vinculo.rows.length === 0
        ) {
          return res.status(403).json({
            mensagem: 'Você não tem permissão para editar esta ficha médica.'
          });
        }
      }

      const {
        capacidade,
        data_nascimento,
        nome_completo,
        altura,
        problemas_saude,
        sexo,
        hormonios
      } = req.body;

      const fichaAtualizada = await modelUsuarios.salvarFichaMedica(id, {
        capacidade,
        data_nascimento,
        nome_completo,
        altura,
        problemas_saude,
        sexo,
        hormonios
      });

      return res.status(200).json({
        mensagem: 'Ficha médica salva com sucesso!',
        fichaMedica: fichaAtualizada
      });
    } catch (error) {
      console.error('Erro ao salvar ficha médica:', error);
      return res.status(500).json({
        mensagem: 'Erro ao salvar ficha médica.'
      });
    }
  },

  async listarDependentes(req, res) {
    try {
      const responsavelId = Number(req.params.responsavel_id);

      if (
        responsavelId !== Number(req.usuario.id) ||
        !TIPOS_RESPONSAVEIS.includes(req.usuario.tipo_usuario)
      ) {
        return res.status(403).json({
          mensagem: 'Você só pode listar os dependentes vinculados à sua conta.'
        });
      }

      const dependentes = await modelUsuarios.listarDependentes(responsavelId);

      return res.status(200).json({ dependentes });
    } catch (error) {
      console.error('Erro ao listar dependentes:', error);
      return res.status(500).json({
        mensagem: 'Erro ao buscar dependentes.'
      });
    }
  },

  // PATCH: atualizar apelido de um vínculo específico.
  async atualizarApelidoDependente(req, res) {
    try {
      const vinculoId = Number(req.params.vinculo_id);
      const responsavelId = Number(req.usuario.id);

      if (!Number.isInteger(vinculoId) || vinculoId <= 0) {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'ID do vínculo inválido.'
        });
      }

      if (!TIPOS_RESPONSAVEIS.includes(req.usuario.tipo_usuario)) {
        return res.status(403).json({
          sucesso: false,
          mensagem: 'Somente responsáveis podem alterar apelidos.'
        });
      }

      const { apelido } = req.body;

      if (
        apelido !== null &&
        apelido !== undefined &&
        (typeof apelido !== 'string' || apelido.trim().length > 80)
      ) {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'O apelido deve ter no máximo 80 caracteres.'
        });
      }

      // confere o responsável antes de permitir a alteração.
      const vinculo = await db.query(
        `SELECT id
         FROM responsaveis_dependentes
         WHERE id = $1 AND responsavel_id = $2`,
        [vinculoId, responsavelId]
      );

      if (vinculo.rowCount === 0) {
        return res.status(404).json({
          sucesso: false,
          mensagem: 'Vínculo não encontrado para esta conta.'
        });
      }

      const apelidoLimpo =
        typeof apelido === 'string' ? apelido.trim() || null : null;

      const resultado = await modelUsuarios.atualizarApelidoDependente(
        vinculoId,
        apelidoLimpo
      );

      return res.status(200).json({
        sucesso: true,
        mensagem: 'Apelido atualizado com sucesso.',
        vinculo: resultado
      });
    } catch (error) {
      console.error('Erro ao atualizar apelido:', error);
      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro ao atualizar apelido.'
      });
    }
  },

  async vincularDependente(req, res) {
    return res.status(403).json({
      sucesso: false,
      mensagem: 'Use o sistema de convites para vincular um dependente.'
    });
  },

  async desvincularDependente(req, res) {
    try {
      const vinculoId = Number(req.params.vinculo_id);

      const resultado = await db.query(
        `DELETE FROM responsaveis_dependentes
         WHERE id = $1 AND responsavel_id = $2
         RETURNING id`,
        [vinculoId, req.usuario.id]
      );

      if (resultado.rowCount === 0) {
        return res.status(404).json({
          mensagem: 'Vínculo não encontrado para esta conta.'
        });
      }

      return res.status(200).json({
        mensagem: 'Dependente desvinculado com sucesso.'
      });
    } catch (error) {
      console.error('Erro ao desvincular dependente:', error);
      return res.status(500).json({
        mensagem: 'Erro ao desvincular dependente.'
      });
    }
  },

  async buscarHistoricoDoses(req, res) {
    try {
      const id = Number(req.params.usuario_id);

      if (id !== Number(req.usuario.id)) {
        const vinculo = await db.query(
          `SELECT 1 FROM responsaveis_dependentes
           WHERE responsavel_id = $1 AND dependente_id = $2`,
          [req.usuario.id, id]
        );

        if (
          !TIPOS_RESPONSAVEIS.includes(req.usuario.tipo_usuario) ||
          vinculo.rows.length === 0
        ) {
          return res.status(403).json({
            mensagem: 'Você não tem permissão para acessar este histórico.'
          });
        }
      }

      const historico = await modelUsuarios.buscarHistoricoDoses(id);

      return res.status(200).json({ historico });
    } catch (error) {
      console.error('Erro ao buscar histórico de doses:', error);
      return res.status(500).json({
        mensagem: 'Erro ao buscar histórico de doses.'
      });
    }
  }
};
