'use strict'

module.exports = {
  plugins: ['check-file'],
  overrides: [
    {
      files: ['**/*.mjs'],
      rules: {
        'check-file/filename-naming-convention': [
          'error',
          // potional leading underscore followed by camelcase
          { '**/*.mjs': '?(_)+([a-z])*([a-z0-9])*(_+([a-z0-9]))' },
          { ignoreMiddleExtensions: true },
        ],
      },
    },
    {
      files: ['*.{integ,spec,test}.{,c,m}js'],
      rules: {
        // the void statement allows silencing floating promise warnings in test() it(), suite(), describe()
        'no-void': ['error', { allowAsStatement: true }],
      },
    },
  ],
}
