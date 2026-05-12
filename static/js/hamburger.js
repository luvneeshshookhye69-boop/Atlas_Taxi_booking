(function(){
  function toggleMenu(open){
    var menu = document.getElementById('passengerMenu');
    var overlay = document.getElementById('menuOverlay');
    if(!menu) return;
    if(open){
      menu.classList.add('open');
      if(overlay) overlay.classList.add('visible');
      menu.setAttribute('aria-hidden','false');
    } else {
      menu.classList.remove('open');
      if(overlay) overlay.classList.remove('visible');
      menu.setAttribute('aria-hidden','true');
    }
  }

  function init(){
    // support multiple hamburger buttons (booking/dashboard)
    document.querySelectorAll('.hamburger').forEach(function(btn){
      btn.addEventListener('click', function(e){
        console.debug('hamburger clicked', btn.id);
        var menu = document.getElementById('passengerMenu');
        if(!menu) return;
        var open = menu.classList.contains('open');
        toggleMenu(!open);
      });
    });

    var overlay = document.getElementById('menuOverlay');
    if(overlay) overlay.addEventListener('click', function(){ toggleMenu(false); });

    // close menu when clicking a menu item and allow link navigation
    var menu = document.getElementById('passengerMenu');
    if(menu){
      menu.querySelectorAll('.menu-item').forEach(function(mi){
        mi.addEventListener('click', function(e){
          e.preventDefault();
          var route = mi.getAttribute('data-route') || mi.getAttribute('href') || null;
          console.debug('menu item clicked', route || mi.textContent);
          // close menu and navigate after a short delay so overlay/menu transition finishes
          toggleMenu(false);
          if(route){
            // whitelist routes that exist in the app (public pages + passenger paths)
            var whitelist = ['/passenger', '/passenger/dashboard', '/passenger/booking', '/passenger/receipt', '/logout', '/about', '/services', '/reviews', '/contact', '/'];
            var safeToNavigate = false;
            for(var i=0;i<whitelist.length;i++){
              var w = whitelist[i];
              if(route === w || route.indexOf(w) === 0){ safeToNavigate = true; break; }
            }
            if(safeToNavigate){
              setTimeout(function(){ window.location.href = route; }, 220);
            } else {
              showMenuNotice('Page not available yet — coming soon');
            }
          }
        });
      });
    }

    // close on escape
    document.addEventListener('keydown', function(e){ if(e.key === 'Escape') toggleMenu(false); });
  }

  document.addEventListener('DOMContentLoaded', init);
})();

function showMenuNotice(msg){
  try{
    var n = document.createElement('div');
    n.textContent = msg;
    n.style.position = 'fixed';
    n.style.top = '72px';
    n.style.left = '50%';
    n.style.transform = 'translateX(-50%)';
    n.style.background = 'rgba(11,18,32,0.95)';
    n.style.color = '#fff';
    n.style.padding = '10px 14px';
    n.style.borderRadius = '8px';
    n.style.zIndex = 2200;
    n.style.boxShadow = '0 8px 20px rgba(2,6,23,0.2)';
    document.body.appendChild(n);
    setTimeout(function(){ n.style.opacity = '0'; n.style.transition = 'opacity 300ms ease'; }, 1600);
    setTimeout(function(){ if(n && n.parentNode) n.parentNode.removeChild(n); }, 2000);
  }catch(e){ alert(msg); }
}
