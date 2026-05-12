// Accessibility, translation, and voice booking helpers for passenger UI
(function(){
  function $(id){return document.getElementById(id)}

  // simple translations for UI labels (multiple languages)
  var translations = {
    en: {
      help_title: 'Help & Support',
      help_text: 'Click on the map to set pickup or destination. Use Voice Booking to speak addresses. Use Color-blind mode for high contrast.'
    ,
      high_contrast: 'High Contrast'
    },
    fr: {
      help_title: 'Aide & Support',
      help_text: 'Cliquez sur la carte pour définir le point de départ ou la destination. Utilisez la saisie vocale pour dicter les adresses. Mode daltonien pour un contraste élevé.'
    ,
      high_contrast: 'Contraste élevé'
    },
    es: {
      help_title: 'Ayuda y Soporte',
      help_text: 'Haga clic en el mapa para establecer la recogida o el destino. Use la reserva por voz para dictar direcciones. Use el modo para daltónicos para mayor contraste.'
    ,
      high_contrast: 'Alto Contraste'
    },
    pt: {
      help_title: 'Ajuda e Suporte',
      help_text: 'Clique no mapa para definir o ponto de partida ou destino. Use a reserva por voz para ditar endereços. Use o modo daltônico para alto contraste.'
    ,
      high_contrast: 'Alto Contraste'
    },
    ar: {
      help_title: 'المساعدة والدعم',
      help_text: 'انقر على الخريطة لتحديد نقطة الالتقاط أو الوجهة. استخدم الحجز الصوتي لتحديد العناوين. استخدم وضع عمى الألوان للتباين العالي.'
    ,
      high_contrast: 'تباين عالي'
    }
  };

  // color-blind (high-contrast) toggle
  function toggleColorBlind(){
    var body = document.body;
    if(body.classList.contains('color-blind')){ body.classList.remove('color-blind'); } else { body.classList.add('color-blind'); }
  }

  // High-contrast mode for visually impaired users (persistent)
  function toggleHighContrast(){
    var body = document.body;
    var enabled = body.classList.toggle('high-contrast');
    try{ localStorage.setItem('alts_high_contrast', enabled ? '1' : '0'); }catch(e){}
    // update aria-pressed state if button exists
    var btn = $('highcontrast_btn'); if(btn) btn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
  }

  // help modal
  function showHelp(){
    var lang = $('lang_select') ? $('lang_select').value : 'en';
    var t = translations[lang] || translations.en;
    var modal = document.createElement('div');
    modal.className = 'help-modal';
    modal.innerHTML = '<div class="help-inner"><h3>'+t.help_title+'</h3><p>'+t.help_text+'</p><div style="text-align:right"><button id="help_close" class="btn">Close</button></div></div>';
    document.body.appendChild(modal);
    $('help_close').addEventListener('click', function(){ modal.remove(); });
  }

  // Read aloud current pickup/destination/estimate
  function readAloud(){
    var pickup = $('pickup_input') ? $('pickup_input').value : '';
    var dest = $('dest_input') ? $('dest_input').value : '';
    var est = $('est_fare') ? $('est_fare').textContent : '';
    var text = 'Pickup: ' + pickup + '. Destination: ' + dest + '. ' + 'Estimated fare: ' + est;
    if(window.speechSynthesis){
      var u = new SpeechSynthesisUtterance(text);
      var langSel = $('lang_select') ? $('lang_select').value : 'en';
      var langMap = {en:'en-US', fr:'fr-FR', es:'es-ES', pt:'pt-PT', ar:'ar-SA'};
      u.lang = langMap[langSel] || 'en-US';
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } else {
      alert('Read aloud not supported in this browser');
    }
  }

  // Voice booking: basic speech-to-text for pickup/destination using Web Speech API
  function startVoiceBooking(){
    var recognition = null;
    if(window.SpeechRecognition || window.webkitSpeechRecognition){
      var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      recognition = new SR();
      // set recognition language from selector
      var langSel = $('lang_select') ? $('lang_select').value : 'en';
      var langMap = {en:'en-US', fr:'fr-FR', es:'es-ES', pt:'pt-PT', ar:'ar-SA'};
      recognition.lang = langMap[langSel] || 'en-US';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
    }
    if(!recognition){ alert('Voice booking not supported in this browser'); return; }
    var mode = confirm('Click OK to capture Pickup (Cancel for Destination)') ? 'pickup' : 'destination';
    recognition.onresult = function(evt){
      var text = evt.results[0][0].transcript;
      if(mode==='pickup'){ if($('pickup_input')) $('pickup_input').value = text; }
      else { if($('dest_input')) $('dest_input').value = text; }
    };
    recognition.onerror = function(e){ console.warn('Voice error', e); };
    recognition.start();
  }

  // language switch updates small UI strings (help modal contents are translated)
  function initLanguage(){
    var sel = $('lang_select');
    if(!sel) return;
    sel.addEventListener('change', function(){
      // we could translate labels; for now update help button title
      if(sel.value === 'fr'){
        if($('help_btn')) $('help_btn').textContent = 'Aide';
        if($('readaloud_btn')) $('readaloud_btn').textContent = 'Lire';
        if($('colorblind_btn')) $('colorblind_btn').textContent = 'Daltonien';
        if($('voice_btn')) $('voice_btn').textContent = 'Vocal';
        if($('access_btn')) $('access_btn').textContent = 'Accessibilité ▾';
      } else {
        if($('help_btn')) $('help_btn').textContent = 'Help';
        if($('readaloud_btn')) $('readaloud_btn').textContent = 'Read Aloud';
        if($('colorblind_btn')) $('colorblind_btn').textContent = 'Color-blind';
        if($('highcontrast_btn')) $('highcontrast_btn').textContent = 'High Contrast';
        if($('voice_btn')) $('voice_btn').textContent = 'Voice Booking';
        if($('access_btn')) $('access_btn').textContent = 'Accessibility ▾';
      }
    });
  }

  document.addEventListener('DOMContentLoaded', function(){
    // wire individual menu buttons if present
    if($('colorblind_btn')) $('colorblind_btn').addEventListener('click', toggleColorBlind);
    // create or wire high-contrast toggle button dynamically for availability across templates
    if(!$('highcontrast_btn') && $('access_menu')){
      try{
        var hc = document.createElement('button');
        hc.id = 'highcontrast_btn';
        var lang = $('lang_select') ? $('lang_select').value : 'en';
        hc.textContent = (translations[lang] && translations[lang].high_contrast) ? translations[lang].high_contrast : 'High Contrast';
        hc.className = 'btn';
        hc.setAttribute('aria-pressed','false');
        hc.addEventListener('click', toggleHighContrast);
        // insert near colorblind btn if present
        var cb = $('colorblind_btn');
        if(cb && cb.parentNode){ cb.parentNode.insertBefore(hc, cb.nextSibling); }
        else { $('access_menu').appendChild(hc); }
      }catch(e){console.warn('hc create failed', e)}
    }
    if($('highcontrast_btn')) $('highcontrast_btn').addEventListener('click', toggleHighContrast);
    if($('help_btn')) $('help_btn').addEventListener('click', showHelp);
    if($('readaloud_btn')) $('readaloud_btn').addEventListener('click', readAloud);
    if($('voice_btn')) $('voice_btn').addEventListener('click', startVoiceBooking);
    initLanguage();

    // restore persisted high-contrast preference
    try{
      var val = localStorage.getItem('alts_high_contrast');
      if(val === '1'){ document.body.classList.add('high-contrast'); if($('highcontrast_btn')) $('highcontrast_btn').setAttribute('aria-pressed','true'); }
    }catch(e){}

    // accessibility menu toggle
    var accessBtn = $('access_btn');
    var menu = $('access_menu');
    if(accessBtn && menu){
      accessBtn.addEventListener('click', function(e){
        e.stopPropagation();
        menu.style.display = (menu.style.display === 'none' || menu.style.display === '') ? 'block' : 'none';
      });
      // close menu when clicking outside
      document.addEventListener('click', function(){ if(menu) menu.style.display = 'none'; });
      menu.addEventListener('click', function(e){ e.stopPropagation(); });
    }
  });

})();
