// Leaflet map integration for Mauritius (demo)
(function(){
	function haversine(lat1, lon1, lat2, lon2) {
		function toRad(x){return x*Math.PI/180}
		var R = 6371; // km
		var dLat = toRad(lat2-lat1);
		var dLon = toRad(lon2-lon1);
		var a = Math.sin(dLat/2)*Math.sin(dLat/2) + Math.cos(toRad(lat1))*Math.cos(toRad(lat2))*Math.sin(dLon/2)*Math.sin(dLon/2);
		var c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
		return R * c;
	}

	function initPassengerMap(){
		var el = document.getElementById('map_passenger');
		if(!el) return;
		var defaultPickup = [-20.1548, 57.5012]; // Port Louis area
		var defaultDest = [-20.0111, 57.5719]; // Grand Baie area
		var map = L.map('map_passenger').setView([-20.3484,57.5522], 10);
		L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© OpenStreetMap contributors'}).addTo(map);

		// small legend overlay for clarity
		try{
			var legend = L.DomUtil.create('div','map-legend');
			legend.innerHTML = '<div><strong>Legend</strong></div><div style="display:flex;gap:8px;align-items:center;margin-top:6px"><div style="width:14px;height:14px;background:#DC2626;border-radius:3px"></div><div>Pickup (P)</div><div style="width:14px;height:14px;background:#2563EB;border-radius:3px;margin-left:8px"></div><div>Destination (D)</div><div style="margin-left:8px">🚗 Driver</div></div>';
			map.getContainer().appendChild(legend);
		}catch(e){}
		var pickupMarker = L.marker(defaultPickup, {draggable:true}).addTo(map).bindPopup('Pickup').openPopup();
		var destMarker = L.marker(defaultDest, {draggable:true}).addTo(map).bindPopup('Destination');
		var routingControl = L.Routing.control({
			waypoints: [pickupMarker.getLatLng(), destMarker.getLatLng()],
			createMarker: function() { return null; },
			addWaypoints: false,
			routeWhileDragging: false,
			show: false
		}).addTo(map);

		function updateFields(){
			var p = pickupMarker.getLatLng();
			var d = destMarker.getLatLng();
			var pickupInput = document.getElementById('pickup_input');
			var destInput = document.getElementById('dest_input');
			if(pickupInput) pickupInput.value = 'Lat:'+p.lat.toFixed(5)+', Lng:'+p.lng.toFixed(5);
			if(document.getElementById('pickup_lat')) document.getElementById('pickup_lat').value = p.lat;
			if(document.getElementById('pickup_lng')) document.getElementById('pickup_lng').value = p.lng;
			if(destInput) destInput.value = 'Lat:'+d.lat.toFixed(5)+', Lng:'+d.lng.toFixed(5);
			if(document.getElementById('dest_lat')) document.getElementById('dest_lat').value = d.lat;
			if(document.getElementById('dest_lng')) document.getElementById('dest_lng').value = d.lng;

			// use routing control to compute the actual route if available
			try{
				routingControl.setWaypoints([p,d]);
			}catch(e){
				// fallback to haversine if routing fails
				var km = haversine(p.lat,p.lng,d.lat,d.lng);
				var distInput = document.getElementById('distance_input');
				if(distInput) distInput.value = km.toFixed(2);
				updateFare(km);
				var estDist = document.getElementById('est_distance');
				var estTime = document.getElementById('est_time');
				var estFare = document.getElementById('est_fare');
				if(estDist) estDist.textContent = km.toFixed(2);
				var minutes = Math.max(3, Math.round((km / 35) * 60));
				if(estTime) estTime.textContent = minutes;
				if(estFare){
					var service = (document.getElementById('service_select')||{}).value || 'Standard';
					var rates = {'Economy':1.0,'Standard':1.5,'Premium':2.5,'VIP':3.5,'Airport':2.2};
					var base = 2.0;
					var rate = rates[service] || 1.5;
					var fare = base + rate * km;
					estFare.textContent = fare.toFixed(2) + ' MUR';
				}
			}
		}

		function updateFare(km){
			var service = (document.getElementById('service_select')||{}).value || 'Standard';
			var rates = {'Economy':1.0,'Standard':1.5,'Premium':2.5,'VIP':3.5,'Airport':2.2};
			var vehicleEl = document.querySelector('.vehicle-card.selected');
			var vehicleBase = vehicleEl ? parseFloat(vehicleEl.getAttribute('data-base')||15.5) : 15.5;
			var rate = rates[service] || 1.5;
			var fare = vehicleBase + rate * (parseFloat(km)||0);
			var el = document.getElementById('est_fare');
			if(el) el.textContent = fare.toFixed(2) + ' MUR';
		}

		// expose helpers for other inline scripts (service card clicks)
		try{
			window.updateFields = updateFields;
			window.updatePassengerFields = updateFields;
			window.updateFare = updateFare;
		}catch(e){}

		pickupMarker.on('dragend', updateFields);
		destMarker.on('dragend', updateFields);

		// map click sets pickup or destination depending on radio (or default destination)
		map.on('click', function(e){
			var modeEl = document.querySelector('input[name="map_mode"]:checked');
			var mode = modeEl ? modeEl.value : 'destination';
			var latlng = e.latlng;
			if(mode === 'pickup'){
				pickupMarker.setLatLng(latlng);
			} else {
				destMarker.setLatLng(latlng);
			}
			updateFields();
		});

		// react to service change
		var serviceEl = document.getElementById('service_select');
		if(serviceEl) serviceEl.addEventListener('change', function(){
			var p = pickupMarker.getLatLng();
			var d = destMarker.getLatLng();
			var km = haversine(p.lat,p.lng,d.lat,d.lng);
			updateFare(km);
		});

		// distance input manual edit updates fare
		var distEl = document.getElementById('distance_input');
		if(distEl) distEl.addEventListener('input', function(){
			var km = parseFloat(distEl.value)||0;
			updateFare(km);
		});

		// when routing finds a route, update distance/time/fare from route summary
		routingControl.on('routesfound', function(e){
			try{
				var summary = e.routes[0].summary;
				var km = (summary.totalDistance || 0) / 1000.0;
				var minutes = Math.max(1, Math.round((summary.totalTime || 0) / 60));
				var distInput = document.getElementById('distance_input');
				if(distInput) distInput.value = km.toFixed(2);
				var estDist = document.getElementById('est_distance');
				var estTime = document.getElementById('est_time');
				var estFare = document.getElementById('est_fare');
				if(estDist) estDist.textContent = km.toFixed(2);
				if(estTime) estTime.textContent = minutes;
				if(estFare){
					var service = (document.getElementById('service_select')||{}).value || 'Standard';
					var rates = {'Economy':1.0,'Standard':1.5,'Premium':2.5,'VIP':3.5,'Airport':2.2};
					var vehicleEl = document.querySelector('.vehicle-card.selected');
					var vehicleBase = vehicleEl ? parseFloat(vehicleEl.getAttribute('data-base')||15.5) : 15.5;
					var rate = rates[service] || 1.5;
					var fare = vehicleBase + rate * km;
					estFare.textContent = fare.toFixed(2) + ' MUR';
				}
			}catch(err){
				console.warn('Routing summary parse failed', err);
			}
		});

		updateFields();

		// Poll server for active assigned driver location and show moving car marker
			var driverMarker = null;
			// layer groups to manage markers and polylines (so updates clear previous drawings)
			var assignedLayer = L.layerGroup().addTo(map);
			var polylineLayer = L.layerGroup().addTo(map);
		function pollDriver(){
			fetch('/passenger/active_driver_location', {credentials:'same-origin'}).then(function(res){
				if(!res.ok) {
					// Helpful debug: log non-OK responses (redirect to login or 404)
					return res.text().then(function(t){ console.warn('pollDriver non-ok:', res.status, t); throw new Error('no active driver'); });
				}
				var ct = (res.headers.get('content-type')||'');
				if(ct.indexOf('application/json') === -1){
					return res.text().then(function(t){ console.warn('pollDriver unexpected response:', t); throw new Error('unexpected response'); });
				}
				return res.json();
			}).then(function(js){
					if(js && js.ok){
						var lat = parseFloat(js.lat);
						var lng = parseFloat(js.lng);
						if(!isNaN(lat) && !isNaN(lng)){
							var pos = [lat,lng];
							if(!driverMarker){
								driverMarker = L.marker(pos, {icon: L.divIcon({className:'driver-marker', html:'<div style="background:#111827;color:#fff;padding:6px;border-radius:6px">🚗</div>'}), zIndexOffset:700}).addTo(map);
								driverMarker.bindPopup('Your driver is nearby');
							} else {
								driverMarker.setLatLng(pos);
							}
						}
					}
			}).catch(function(err){ console.warn('pollDriver error', err); });
		}
		setInterval(pollDriver, 5000);
		// wire vehicle card selection to hidden fields and fare update
		document.querySelectorAll('.vehicle-card').forEach(function(card){
			card.addEventListener('click', function(){
				document.querySelectorAll('.vehicle-card').forEach(function(c){c.classList.remove('selected')});
				card.classList.add('selected');
				var type = card.getAttribute('data-type');
				var base = card.getAttribute('data-base');
				var carHidden = document.getElementById('car_type_select_hidden');
				if(carHidden) carHidden.value = type || 'Sedan';
				var p = pickupMarker.getLatLng();
				var d = destMarker.getLatLng();
				var km = haversine(p.lat,p.lng,d.lat,d.lng);
				updateFields();
			})
		});
	}

	function initDriverMap(){
		var el = document.getElementById('map_driver');
		if(!el) return;
		var map = L.map('map_driver').setView([-20.3484,57.5522], 11);
		L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© OpenStreetMap contributors'}).addTo(map);

		// legend on driver map as well
		try{
			var legend2 = L.DomUtil.create('div','map-legend');
			legend2.innerHTML = '<div><strong>Legend</strong></div><div style="display:flex;gap:8px;align-items:center;margin-top:6px"><div style="width:14px;height:14px;background:#DC2626;border-radius:3px"></div><div>Pickup (P)</div><div style="width:14px;height:14px;background:#2563EB;border-radius:3px;margin-left:8px"></div><div>Destination (D)</div><div style="margin-left:8px">🚘 You</div></div>';
			map.getContainer().appendChild(legend2);
		}catch(e){}
		// show demo driver markers (random nearby)
		var drivers = [[-20.1548,57.5012],[-20.18,57.52],[-20.20,57.54],[-20.23,57.56]];
		drivers.forEach(function(p,i){
			L.circleMarker(p,{radius:8,fillColor:'#2563EB',color:'#fff',weight:1,fillOpacity:1}).addTo(map).bindPopup((12 + i*5).toFixed(2) + ' MUR<br>' + ((i+1)*1.2).toFixed(1) + ' km away');
		});

		// show pickup markers for DRIVER_REQUESTS provided by template
		if(window.DRIVER_REQUESTS && Array.isArray(window.DRIVER_REQUESTS)){
			window.DRIVER_REQUESTS.forEach(function(r){
				if(r.pickup_lat && r.pickup_lng){
					var m = L.marker([r.pickup_lat, r.pickup_lng], {icon: L.divIcon({className:'request-marker', html:'<div style="background:#2563EB;color:#fff;padding:6px;border-radius:6px">'+(r.fare||0).toFixed(2)+' MUR</div>'})}).addTo(map);
					m.bindPopup('<strong>Pickup</strong><br/>' + (r.pickup||'N/A') + '<br/><small>Fare '+(r.fare||0).toFixed(2)+' MUR</small>');
				}
			})
		}

		// layer groups to manage assigned markers and polylines for driver map
		var assignedLayer = L.layerGroup().addTo(map);
		var polylineLayer = L.layerGroup().addTo(map);

		// show assigned rides (accepted/on_trip) so driver can see passenger pickup and destination
		try{
		if(window.ASSIGNED_RIDES && Array.isArray(window.ASSIGNED_RIDES)){
			// clear previous assigned markers and polylines
			assignedLayer.clearLayers();
			polylineLayer.clearLayers();
			var bounds = L.latLngBounds();
			window.ASSIGNED_RIDES.forEach(function(a){
				try{
					var hasPickup = a.pickup_lat != null && a.pickup_lng != null;
					var hasDest = a.dest_lat != null && a.dest_lng != null;
					var pickupLatLng = hasPickup ? L.latLng(parseFloat(a.pickup_lat), parseFloat(a.pickup_lng)) : null;
					var destLatLng = hasDest ? L.latLng(parseFloat(a.dest_lat), parseFloat(a.dest_lng)) : null;

					if(pickupLatLng){
						var m = L.marker(pickupLatLng, {icon: L.divIcon({className:'assigned-marker', html:'<div style="background:#DC2626;color:#fff;padding:6px;border-radius:6px">P</div>'}), zIndexOffset:600});
						m.bindTooltip('P', {permanent:true, direction:'top', className:'marker-label'});
						m.bindPopup('<strong>Assigned Pickup</strong><br/>' + (a.pickup||'N/A') + '<br/><small>Fare '+(a.fare||0).toFixed(2)+' MUR</small>');
						assignedLayer.addLayer(m);
						bounds.extend(pickupLatLng);
					}
					if(destLatLng){
						var dm = L.marker(destLatLng, {icon: L.divIcon({className:'dest-marker', html:'<div style="background:#2563EB;color:#fff;padding:6px;border-radius:6px">D</div>'}), zIndexOffset:500});
						dm.bindTooltip('D', {permanent:true, direction:'top', className:'marker-label'});
						dm.bindPopup('<strong>Destination</strong><br/>' + (a.destination||'N/A'));
						assignedLayer.addLayer(dm);
						bounds.extend(destLatLng);
					}

					// draw a polyline between pickup and destination if both exist
					if(pickupLatLng && destLatLng){
						var pl = L.polyline([pickupLatLng, destLatLng], {color:'#FF6600', weight:4, opacity:0.95, dashArray:null});
						polylineLayer.addLayer(pl);
					}
				} catch(e){ console.warn('assigned ride draw failed', e) }
			});

			// fit map to show assigned markers/polylines if any
			if(bounds && typeof bounds.isValid === 'function' ? bounds.isValid() : !!bounds){
				try{ map.fitBounds(bounds.pad(0.35)); var first = assignedLayer.getLayers()[0]; if(first) first.openPopup(); }catch(e){console.warn('fitBounds failed', e)}
			} else {
				if(assignedLayer.getLayers().length){ try{ map.setView(assignedLayer.getLayers()[0].getLatLng(), 13); assignedLayer.getLayers()[0].openPopup(); }catch(e){} }
			}
		}
		} catch(e){ console.warn('Assigned rides processing error', e) }

		// If browser supports geolocation, let driver share live location to server and show own car icon
		if(navigator.geolocation){
			var selfMarker = null;
			function sendLocation(lat,lng){
				fetch('/driver/location', {method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({lat:lat,lng:lng})}).then(function(res){
					if(!res.ok){
						return res.text().then(function(t){ console.warn('sendLocation non-ok', res.status, t); });
					}
					var ct = (res.headers.get('content-type')||'');
					if(ct.indexOf('application/json')===-1){
						return res.text().then(function(t){ console.warn('sendLocation unexpected response', t); });
					}
					return res.json().then(function(js){ if(!js.ok) console.warn('sendLocation response', js); });
				}).catch(function(e){console.warn('loc post failed',e)});
			}
			var watchId = navigator.geolocation.watchPosition(function(pos){
				var lat = pos.coords.latitude;
				var lng = pos.coords.longitude;
				if(!selfMarker){
					selfMarker = L.marker([lat,lng], {icon: L.divIcon({className:'self-marker', html:'<div style="background:#10B981;color:#fff;padding:6px;border-radius:6px">🚘</div>'})}).addTo(map);
					selfMarker.bindPopup('You (driver)');
				} else { selfMarker.setLatLng([lat,lng]); }
				sendLocation(lat,lng);
			}, function(err){ console.warn('geolocation error',err); }, {enableHighAccuracy:true, maximumAge:3000, timeout:5000});
		}
	}

	// initialize when DOM ready
	document.addEventListener('DOMContentLoaded', function(){
		try{ initPassengerMap(); }catch(e){console.warn(e)}
		try{ initDriverMap(); }catch(e){console.warn(e)}
	});

})();
