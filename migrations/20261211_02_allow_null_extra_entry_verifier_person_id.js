'use strict'

module.exports = {
  /**
   * An erilliskirjaus accepted by a faculty has no person to name.
   *
   * One-way: those leave the column NULL, so the constraint cannot be restored.
   */
  up: (queryInterface, Sequelize) =>
    queryInterface.changeColumn('extra_entries', 'verifierPersonId', { type: Sequelize.STRING, allowNull: true }),
  down: () => {}
}
