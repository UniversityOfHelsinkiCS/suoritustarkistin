describe('New entries can be added correctly', function () {
  beforeEach(function () {
    cy.request('/api/seed/no-entries')
  })

  it('When pasting (typing) completions with valid data, correct entries are created and sent to Sisu', () => {
    cy.login('admin').visit('')
    cy.toggleAdminMode()

    cy.get('[data-cy=nav-new-report]').click()
    cy.get('[data-cy=copypaste]').should('be.visible').click()
    cy.get('[data-cy=confirm-sending-button]').should('be.disabled')
    cy.get('[data-cy=paste-field]').type('014979622;0;', {
      delay: 1
    })
    cy.get('#date-picker').clear().type('30.12.2020')
    cy.get('[data-cy=grader-selection] input').click()
    cy.get('[role=listbox]').should('not.contain', 'admin').should('not.contain', 'user')
    cy.get('[role=listbox]').contains('grader').click()

    cy.get('[data-cy=course-selection] input').click()
    cy.get('[role=listbox]').contains('Ohjelmoinnin perusteet (TKT10002)').click()

    cy.get('[data-cy=confirm-sending-button]').should('not.be.disabled').click()

    cy.get('[data-cy=confirm-entries-table]').children().should('have.length', 1)
    cy.get('[data-cy=confirm-entries-table]').children().contains('014979622')
    cy.get('[data-cy=confirm-entries-table]').children().contains('Ohjelmoinnin perusteet')
    cy.get('[data-cy=confirm-entries-table]').children().contains('21.10.2021')

    cy.get('[data-cy=confirm-entries-send]').should('not.be.disabled')
    cy.get('[data-cy=confirm-entries-cancel]').should('not.be.disabled')

    cy.get('[data-cy=confirm-entries-send]').click()
    cy.get('[data-cy=confirm-entries-send-confirm]').click()

    cy.get('[data-cy=report-TKT10002]').contains('Ohjelmoinnin perusteet')

    cy.get('[data-cy=report-TKT10002]').should('contain', 'SENT TO SISU')
    cy.get('[data-cy=report-TKT10002]').should('not.contain', 'NOT SENT')
    cy.get('[data-cy=report-TKT10002]').should('not.contain', 'ERROR(S)')
    cy.get('[data-cy=report-TKT10002]').should('not.contain', 'MISSING ENROLLMENT')

    cy.get('[data-cy=report-student-number]').should('contain', '014979622')
    cy.get('[data-cy=report-sent]')
      .invoke('text')
      .should('match', /^\d{2}\.\d{2}\.\d{4}$/)
  })

  it('When adding entries cancel of confirmation will delete the report', () => {
    cy.login('admin').visit('')
    cy.toggleAdminMode()

    cy.get('[data-cy=nav-new-report]').click()
    cy.get('[data-cy=copypaste]').should('be.visible').click()
    cy.get('[data-cy=confirm-sending-button]').should('be.disabled')
    cy.get('[data-cy=paste-field]').type('014979622;0;', {
      delay: 1
    })
    cy.get('#date-picker').clear().type('30.12.2020')
    cy.get('[data-cy=grader-selection] input').click()
    cy.get('[role=listbox]').should('not.contain', 'admin').should('not.contain', 'user')
    cy.get('[role=listbox]').contains('grader').click()

    cy.get('[data-cy=course-selection] input').click()
    cy.get('[role=listbox]').contains('Ohjelmoinnin perusteet (TKT10002)').click()

    cy.get('[data-cy=confirm-sending-button]').should('not.be.disabled').click()

    cy.get('[data-cy=confirm-entries-send]').should('not.be.disabled')
    cy.get('[data-cy=confirm-entries-cancel]').should('not.be.disabled').click()
    cy.visit('/reports')
    cy.contains('No reports found')
  })

  it('When adding entries without enrolment nothing is sent to Sisu', () => {
    cy.login('admin').visit('')
    cy.toggleAdminMode()

    cy.get('[data-cy=nav-new-report]').click()
    cy.get('[data-cy=copypaste]').should('be.visible').click()
    cy.get('[data-cy=confirm-sending-button]').should('be.disabled')
    cy.get('[data-cy=paste-field]').type('015448314;3', {
      delay: 1
    })
    cy.get('#date-picker').clear().type('30.12.2020')
    cy.get('[data-cy=grader-selection] input').click()
    cy.get('[role=listbox]').should('not.contain', 'admin').should('not.contain', 'user')
    cy.get('[role=listbox]').contains('grader').click()

    cy.get('[data-cy=course-selection] input').click()
    cy.get('[role=listbox]').contains('Ohjelmoinnin jatkokurssi (TKT10003)').click()

    cy.get('[data-cy=confirm-sending-button]').should('not.be.disabled').click()

    cy.get('[data-cy=confirm-entries-table]').contains('Missing enrollment')
    cy.get('[data-cy=confirm-entries-table]').children().should('have.length', 1)
    cy.get('[data-cy=confirm-entries-table]').children().contains('015448314')
    cy.get('[data-cy=confirm-entries-table]').children().contains('30.12.2020')

    cy.get('[data-cy=confirm-entries-cancel]').should('not.be.disabled')
    cy.get('[data-cy=confirm-entries-send-missing-enrolment]').should('not.be.disabled').click()

    cy.get('[data-cy=report-TKT10003]').contains('NOT SENT')
    cy.get('[data-cy=report-TKT10003]').contains('1 MISSING ENROLLMENT')
  })
})

describe('New extra entries can be added correctly', function () {
  beforeEach(function () {
    cy.request('/api/seed/all')
  })

  it('When pasting (typing) completions with valid data, correct entries are created and sent to Sisu', () => {
    cy.login('admin').visit('')
    cy.toggleAdminMode()

    cy.get('[data-cy=nav-new-report]').click()
    cy.get('[data-cy=copypaste-erilliskirjaus]').should('be.visible').click()

    cy.get('[data-cy=confirm-sending-button]').should('be.disabled')
    cy.get('[data-cy=paste-field]').type('015448314;hyv', {
      delay: 1
    })
    cy.get('#date-picker').clear().type('30.12.2020')
    cy.get('[data-cy=grader-selection] input').click()
    cy.get('[role=listbox]').should('not.contain', 'admin').should('not.contain', 'user')
    cy.get('[role=listbox]').contains('grader').click()

    cy.get('[data-cy=course-selection] input').click()
    cy.get('[role=listbox]').contains('Versionhallinta (TKT21015)').click()

    cy.get('[data-cy=confirm-sending-button]').should('not.be.disabled').click()

    cy.get('[data-cy=confirm-entries-table]').children().should('have.length', 1)
    cy.get('[data-cy=confirm-entries-table]').children().contains('015448314')
    cy.get('[data-cy=confirm-entries-table]').children().contains('01.08.2021')
    cy.get('[data-cy=confirm-entries-table]').contains('Erilliskirjaus')

    cy.get('[data-cy=confirm-entries-cancel]').should('not.be.disabled')
    cy.get('[data-cy=confirm-entries-send]').should('not.be.disabled').click()
    cy.get('[data-cy=confirm-entries-send-confirm]').click()

    cy.get('[data-cy=report-TKT21015]').should('contain', 'SENT TO SISU')
    cy.get('[data-cy=report-table-row-015448314]').within(() => {
      cy.get('[data-cy=entry-accordion]').should('contain', 'Erilliskirjaus (TKT21015)').click()
      cy.get('[data-cy=report-course-content]').should('be.visible').and('contain', 'Study right id')
    })
  })
})
