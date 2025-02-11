// projects/shell-app/webpack.config.js
const ModuleFederationPlugin = require('webpack/lib/container/ModuleFederationPlugin');

module.exports = {
  output: {
    publicPath: "auto",  // Ensures assets are loaded correctly
  },
  resolve: {
    extensions: [".ts", ".js"],
  },
  plugins: [
    new ModuleFederationPlugin({
      name: 'shellApp',
      remotes: {
        remoteApp: 'remoteApp@http://localhost:4201/remoteEntry.js',  // Loading remoteEntry.js
      },
      shared: ['@angular/core', '@angular/common', '@angular/router'], // Shared libraries
    }),
  ],
};
