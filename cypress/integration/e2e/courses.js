describe('Creating and assigning courses work', function () {
  before(function () {
    cy.request('/api/seed/all')
  })

  it('Admin cannot create invalid course', () => {
    cy.login('admin').visit('')
    cy.toggleAdminMode()
    cy.get('[data-cy=nav-courses]').click()
    cy.get('[data-cy=add-course-button]').click()
    cy.get('[data-cy=add-course-name] input').type('Testi kurssi')
    cy.get('[data-cy=add-course-code] input').type('TKT20042')
    cy.get('[data-cy=add-course-language] input').type('fi')
    cy.get('[data-cy=add-course-credits] input').type('1,0')
    cy.get('[data-cy=add-course-confirm]').should('not.be.disabled')

    // Missing course name
    cy.get('[data-cy=add-course-name] input').clear()
    cy.get('[data-cy=add-course-confirm]').should('be.disabled')

    cy.get('[data-cy=add-course-name] input').type('Testi kurssi')
    cy.get('[data-cy=add-course-confirm]').should('not.be.disabled')
    cy.get('[data-cy=add-course-code] input').clear()
    cy.get('[data-cy=add-course-confirm]').should('be.disabled')

    // Invalid language
    cy.get('[data-cy=add-course-code] input').type('AYTKT12345')
    cy.get('[data-cy=add-course-confirm]').should('not.be.disabled')
    cy.get('[data-cy=add-course-language] input').type('se')
    cy.get('[data-cy=add-course-confirm]').should('be.disabled')

    // Missing language
    cy.get('[data-cy=add-course-language] input').clear()
    cy.get('[data-cy=add-course-confirm]').should('be.disabled')

    // Missing credits
    cy.get('[data-cy=add-course-language] input').type('fi')
    cy.get('[data-cy=add-course-confirm]').should('not.be.disabled')
    cy.get('[data-cy=add-course-credits] input').clear()
    cy.get('[data-cy=add-course-confirm]').should('be.disabled')

    // Graders and grade scales can be added but are not required
    // The Autocomplete listbox renders in a portal, so the options are not descendants
    // of the control and each one carries its own data-cy instead.
    cy.get('[data-cy=add-course-grader] input').click()
    cy.get('[data-cy=grader-option-grader]').click()
    cy.get('[data-cy=add-course-grader] input').type('{esc}')

    cy.get('[data-cy=add-course-grade-scale] input').click()
    cy.get('[data-cy=grade-scale-option-sis-0-5]').click()

    cy.logout()
  })

  it('Admin can add responsible persons from Sisu as graders without access', () => {
    const option = (name) => cy.get(`[data-cy="grader-option-${name}"]`)
    const picker = () => cy.get('[data-cy=add-course-grader] input')

    cy.login('admin').visit('')
    cy.toggleAdminMode()
    cy.get('[data-cy=nav-courses]').click()
    cy.get('[data-cy=add-course-button]').click()
    cy.get('[data-cy=add-course-name] input').type('Responsible persons')
    cy.get('[data-cy=add-course-code] input').type('TKT20043')
    cy.get('[data-cy=add-course-language] input').type('fi')
    cy.get('[data-cy=add-course-credits] input').type('5,0')
    cy.get('[data-cy=fetch-from-sisu]').click()

    // Nobody is added until picked, not even those who already grade
    cy.get('[data-cy=add-course-grader]').should('contain', '5 responsible persons found in Sisu')
    cy.get('[data-cy=add-course-grader] .MuiChip-root').should('not.exist')

    // With nobody picked, the picker asks for a choice until someone is
    cy.get('[data-cy=add-course-grader]')
      .should('contain', 'Choose who grades this course in Suotar')
      .and('have.attr', 'data-needs-pick')

    // The responsible persons come first in the picker, each with their roles
    picker().click()
    cy.contains('.MuiAutocomplete-groupLabel', 'Responsible persons in Sisu')
    option('Olli Office').should('contain', 'administrative-person').and('not.contain', 'Suotar')
    option('Erkki External').should('contain', 'No employee number in Sisu').and('have.attr', 'aria-disabled', 'true')
    option('Ulla Username').should('contain', 'No username in Sisu').and('have.attr', 'aria-disabled', 'true')
    option('Gunnar Grader').should('contain', 'responsible-teacher').click()
    cy.get('[data-cy=add-course-grader]').should('contain', 'Gunnar Grader')
    cy.get('[data-cy=add-course-grader]')
      .should('not.contain', 'Choose who grades this course in Suotar')
      .and('not.have.attr', 'data-needs-pick')

    // The list stays open through picking and unpicking
    option('Tiina Teacher').click()
    cy.get('[data-cy=add-course-grader]').should('contain', 'Tiina Teacher')
    option('Tiina Teacher').click()
    cy.get('[data-cy=add-course-grader]').should('not.contain', 'Tiina Teacher')
    option('Tiina Teacher').click()
    cy.get('[data-cy=add-course-grader]').should('contain', 'Tiina Teacher')
    picker().type('{esc}')
    cy.get('[data-cy=add-course-confirm]').click()

    cy.contains('tr', 'TKT20043').should('contain', 'Tiina Teacher').and('not.contain', 'Olli Office')

    // Editing the picker must not drop graders without the grader role
    cy.get('[data-cy=TKT20043-edit-button]').click()
    cy.get('[data-cy=edit-course-grader]').should('contain', 'Tiina Teacher')
    cy.get('[data-cy=edit-course-grader] .MuiChip-root')
      .contains(/^grader$/)
      .parent()
      .find('.MuiChip-deleteIcon')
      .click()
    cy.get('[data-cy=edit-course-confirm]').click()

    cy.contains('tr', 'TKT20043').should('contain', 'Tiina Teacher')

    // Closing with Esc must not leak the fetched list into another course
    cy.get('[data-cy=TKT20043-edit-button]').click()
    cy.get('[data-cy=fetch-graders]').click()
    cy.get('[data-cy=edit-course-grader]').should('contain', 'responsible persons found in Sisu')
    cy.get('body').type('{esc}')
    cy.get('[data-cy=TKT10003-edit-button]').click()
    cy.get('[data-cy=edit-course-grader]')
      .should('exist')
      .and('not.contain', 'Tiina Teacher')
      .and('not.contain', 'responsible persons found in Sisu')
    cy.get('body').type('{esc}')
    cy.logout()
  })

  it('Admin fills a new course from Sisu by its code, replacing what was typed', () => {
    cy.login('admin').visit('')
    cy.toggleAdminMode()
    cy.get('[data-cy=nav-courses]').click()
    cy.get('[data-cy=add-course-button]').click()
    cy.get('[data-cy=fetch-from-sisu]').should('be.disabled')
    cy.get('[data-cy=add-course-code] input').type('TKT20045')
    cy.get('[data-cy=add-course-language] input').type('en')
    cy.get('[data-cy=fetch-from-sisu]').click()

    cy.get('[data-cy=add-course-name] input').should('have.value', 'Tietokantojen perusteet')
    cy.get('[data-cy=add-course-language] input').should('have.value', 'fi')
    cy.get('[data-cy=add-course-credits] input').should('have.value', '5')
    cy.get('[data-cy=add-course-grade-scale] input').should('have.value', 'sis-0-5')
    cy.get('[data-cy=add-course-grader]').should('contain', 'responsible persons found in Sisu')
    cy.get('[data-cy=add-course-grader] .MuiChip-root').should('not.exist')

    // Fetching again replaces everything filled so far, picked graders included
    cy.get('[data-cy=add-course-grader] input').click()
    cy.get('[data-cy="grader-option-Gunnar Grader"]').click()
    cy.get('[data-cy=add-course-grader] input').type('{esc}')
    cy.get('[data-cy=add-course-code] input').clear().type('TKT20044')
    cy.get('[data-cy=fetch-from-sisu]').click()
    cy.get('[data-cy=add-course-name] input').should('have.value', 'Individual studies')
    cy.get('[data-cy=add-course-language] input').should('have.value', 'en')
    cy.get('[data-cy=add-course-credits] input').should('have.value', '10')
    cy.get('[data-cy=add-course-grade-scale] input').should('have.value', 'sis-hyl-hyv')
    cy.get('[data-cy=add-course-grader] .MuiChip-root').should('not.exist')

    cy.get('[data-cy=add-course-code] input').clear().type('TKT20045')
    cy.get('[data-cy=fetch-from-sisu]').click()
    cy.get('[data-cy=add-course-name] input').should('have.value', 'Tietokantojen perusteet')
    cy.get('[data-cy=add-course-grade-scale] input').should('have.value', 'sis-0-5')
    cy.get('[data-cy=add-course-confirm]').click()

    cy.contains('tr', 'TKT20045').should('contain', 'Tietokantojen perusteet').and('not.contain', 'grader')
    cy.logout()
  })

  it('KOPA user manages KOPA courses, adding graders only from Sisu', () => {
    const row = (courseCode) => cy.contains('tr', courseCode)

    cy.login('grader').visit('')
    cy.get('[data-cy=nav-courses]').should('not.exist')
    cy.logout()

    // TKT10005 has seeded completions
    cy.login('admin').visit('')
    cy.toggleAdminMode()
    cy.get('[data-cy=nav-courses]').click()
    cy.get('[data-cy=TKT10005-edit-button]').click()
    cy.get('[data-cy=check-is-kopa-course]').click()
    cy.get('[data-cy=edit-course-confirm]').click()
    cy.logout()

    cy.login('kopa').visit('')
    cy.get('[data-cy=nav-courses]').click()
    row('TKT10005').should('exist')
    row('TKT10003').should('not.exist')
    cy.contains('th', 'New Mooc Course').should('not.exist')

    row('TKT10005').find('[data-cy=delete-course-button]').should('be.disabled')
    cy.get('[data-cy=TKT10005-edit-button]').click()
    cy.get('[data-cy=edit-course-code] input').should('be.disabled')
    cy.get('[data-cy=check-is-kopa-course]').should('not.exist')
    cy.contains('Use as erilliskirjaus').should('not.exist')
    cy.contains('Use new mooc platform').should('not.exist')
    cy.get('body').type('{esc}')

    cy.get('[data-cy=add-course-button]').click()
    cy.get('[data-cy=add-course-code] input').type('TKT20044')

    // No grader list to pick from before fetching
    cy.get('[data-cy=add-course-grader] input').click()
    cy.contains('No options')
    cy.get('[data-cy=add-course-code] input').click()

    // A credit range in Sisu fills the KOPA range, and its maximum the default credits
    cy.get('[data-cy=fetch-from-sisu]').click()
    cy.get('[data-cy=add-course-name] input').should('have.value', 'Individual studies')
    cy.get('[data-cy=add-course-language] input').should('have.value', 'en')
    cy.get('[data-cy=add-course-grade-scale] input').should('have.value', 'sis-hyl-hyv')
    cy.get('[data-cy=course-min-credits] input').should('have.value', '1')
    cy.get('[data-cy=course-max-credits] input').should('have.value', '10')
    cy.get('[data-cy=add-course-credits] input').should('have.value', '10')
    cy.get('[data-cy=add-course-credits]').should('contain', '1–10 op in Sisu')

    cy.get('[data-cy=add-course-grader] input').click()
    cy.get('[data-cy="grader-option-Gunnar Grader"]').click()
    cy.get('[data-cy="grader-option-Tiina Teacher"]').click()
    cy.get('[data-cy=add-course-grader] input').type('{esc}')
    cy.get('[data-cy=add-course-confirm]').click()

    row('TKT20044').should('contain', 'grader').and('contain', 'Tiina Teacher')
    row('TKT20044').find('[data-cy=delete-course-button]').click()
    cy.get('[data-cy=confirm-course-deletion-button]').click()
    row('TKT20044').should('not.exist')
    cy.logout()
  })
})
