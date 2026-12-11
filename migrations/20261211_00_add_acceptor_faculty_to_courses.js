'use strict'

// The code of the faculty Sisu names as the acceptor of a KOPA course's erilliskirjaus
module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.addColumn('courses', 'acceptorFaculty', { type: Sequelize.STRING, allowNull: true })
  },

  down: async (queryInterface) => {
    await queryInterface.removeColumn('courses', 'acceptorFaculty')
  }
}
