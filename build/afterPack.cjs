const path = require('path')

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return

  const { rcedit } = await import('rcedit')
  const appInfo = context.packager.appInfo
  const exePath = path.join(context.appOutDir, `${appInfo.productFilename}.exe`)
  const iconPath = path.join(context.packager.projectDir, 'build', 'icon.ico')

  await rcedit(exePath, {
    icon: iconPath,
    'file-version': appInfo.shortVersion || appInfo.buildVersion,
    'product-version': appInfo.shortVersionWindows || appInfo.version,
    'version-string': {
      ProductName: appInfo.productName,
      FileDescription: appInfo.description || appInfo.productName,
      CompanyName: appInfo.companyName || appInfo.productName,
      LegalCopyright: appInfo.copyright || '',
      InternalName: appInfo.productFilename,
      OriginalFilename: `${appInfo.productFilename}.exe`
    }
  })
}
