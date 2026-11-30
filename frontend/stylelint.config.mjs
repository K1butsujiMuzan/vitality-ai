/** @type {import('stylelint').Config} */
const config = {
  extends: ['stylelint-config-standard-scss'],
  rules: {
    'selector-class-pattern': '^[a-z][a-zA-Z0-9]*(-[a-zA-Z0-9]*)*$',
    'custom-property-pattern':
      '^([a-z][a-z0-9]*(-[a-z0-9]+)*|[a-z][a-zA-Z0-9]*)$',
    'declaration-empty-line-before': 'never',
    'scss/at-rule-conditional-no-parentheses': null,
    'scss/operator-no-newline-after': null,
    'property-no-deprecated': [
      true,
      {
        ignoreProperties: ['clip'],
      },
    ],
    'selector-max-id': 0,
    'unit-allowed-list': [
      '%',
      'rem',
      'em',
      'px',
      'dvh',
      'ms',
      'fr',
      'deg',
      'vw',
      'dvw',
    ],
  },
}

export default config