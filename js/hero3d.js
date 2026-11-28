(function () {
  let implementation = null;
  let loading = null;
  let instance = null;
  let queuedScroll = 0;
  window.CODHero = {
    init(canvas, options) {
      const facade = {
        setScroll(value) {
          queuedScroll = value;
          if (instance) instance.setScroll(value);
        },
        destroy() {
          if (instance) instance.destroy();
          instance = null;
        }
      };
      loading = import('./hero3d-cloud.js').then(function (module) {
        implementation = module.init;
        if (!facade.destroyed) {
          instance = implementation(canvas, options || {});
          if (instance) instance.setScroll(queuedScroll);
        }
      }).catch(function (error) {
        console.error('COD New Era: não foi possível carregar a nuvem 3D.', error);
      });
      const originalDestroy = facade.destroy;
      facade.destroy = function () {
        facade.destroyed = true;
        originalDestroy();
      };
      return facade;
    }
  };
})();