// webpack.config.js in remote-app
const ModuleFederationPlugin = require('webpack/lib/container/ModuleFederationPlugin');

module.exports = {
  output: {
    publicPath: 'auto', // Ensures assets load correctly
  },
  resolve: {
    extensions: ['.ts', '.js'],
  },
  plugins: [
    new ModuleFederationPlugin({
      name: 'remoteApp',
      filename: 'remoteEntry.js',
      exposes: {
        './Module': './projects/remote-app/src/app/remote/remote.module.ts', // Exposing the module
      },
      shared: ['@angular/core', '@angular/common', '@angular/router'], // Shared libraries
    }),
  ],
};
