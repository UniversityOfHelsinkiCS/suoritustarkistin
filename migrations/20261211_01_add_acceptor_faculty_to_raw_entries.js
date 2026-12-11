'use strict'

// The faculty chosen in place of a grader, by code
module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.addColumn('raw_entries', 'acceptorFaculty', { type: Sequelize.STRING, allowNull: true })
  },

  down: async (queryInterface) => {
    await queryInterface.removeColumn('raw_entries', 'acceptorFaculty')
  }
}
