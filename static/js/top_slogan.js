(function(){
  const slogan = document.getElementById('topSlogan');
  if(!slogan) return;

  const themes = ['slogan-theme-1','slogan-theme-2','slogan-theme-3'];
  let idx = 0;

  // initialize animation unless user prefers reduced motion
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(!prefersReduced) slogan.classList.add('animated');

  function applyTheme(i){
    slogan.classList.remove(...themes);
    slogan.classList.add(themes[i % themes.length]);
  }

  applyTheme(idx);

  // entry animation: add 'enter' shortly after load to trigger stagger
  window.requestAnimationFrame(()=>{
    setTimeout(()=> slogan.classList.add('enter'), 120);
  });

  // click cycles theme
  slogan.addEventListener('click', ()=>{
    idx = (idx + 1) % themes.length;
    applyTheme(idx);
  });

  // keyboard accessibility (Enter or Space)
  slogan.addEventListener('keydown', (e)=>{
    if(e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar'){
      e.preventDefault();
      slogan.click();
    }
  });

  // small tooltip toggled on long hover (for discoverability)
  let hoverTimer = null;
  slogan.addEventListener('mouseenter', ()=>{
    hoverTimer = setTimeout(()=>{
      slogan.setAttribute('title','Click to change style');
    }, 500);
  });
  slogan.addEventListener('mouseleave', ()=>{
    clearTimeout(hoverTimer);
    slogan.removeAttribute('title');
  });
})();
