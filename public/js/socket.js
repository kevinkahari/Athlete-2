// public/js/socket.js - Socket.io Real-Time Communications client
document.addEventListener('DOMContentLoaded', () => {
  // 1. Establish connection to Socket.io server
  // On secure HTTPS environments, it will hook over wss://
  let socket;
  try {
    socket = io();
  } catch (err) {
    console.warn('Socket.io library not loaded yet or offline. Real-time fallback enabled.', err);
    return;
  }

  const chatContainer = document.getElementById('chatWindow');
  const chatBody = document.getElementById('chatBody');
  const chatForm = document.getElementById('chatForm');
  const chatInput = document.getElementById('chatInput');
  const threadItems = document.querySelectorAll('.thread-item');
  
  let activePartnerId = null;
  let currentUserId = null;

  // Read current user ID from a meta tag or window global variables (which we will inject in layout!)
  const metaUserId = document.querySelector('span[id="profileDropdownBtn"]');
  
  // Register client session with Socket server on connection
  socket.on('connect', () => {
    console.log('⚡ Socket connected to Elite secure communications server.');
  });

  // Handle incoming message events from the WebSockets pipeline
  socket.on('receive_message', (msg) => {
    console.log('✉️ New websocket message received:', msg);
    
    // Check if the message is from our active chat partner
    if (activePartnerId && parseInt(msg.sender_id) === parseInt(activePartnerId)) {
      renderChatBubble(msg, 'received');
      scrollToBottom();
      
      // Update last message preview in the sidebar
      updateSidebarPreview(msg.sender_id, msg.content, false);
      
      // Send read receipt trigger back to the server
      socket.emit('message_read', { sender_id: msg.sender_id, receiver_id: msg.receiver_id });
    } else {
      // Background notifications: Add red alert badge and update sidebar thread preview
      updateSidebarPreview(msg.sender_id, msg.content, true);
      triggerBackgroundNotification(msg);
    }
  });

  // Thread item list click handlers
  threadItems.forEach(item => {
    item.addEventListener('click', () => {
      const partnerId = item.getAttribute('data-partner-id');
      
      // Toggle active states in sidebar
      threadItems.forEach(i => i.classList.remove('active'));
      item.classList.add('active');
      
      // Remove unread indicators
      const preview = item.querySelector('.thread-preview');
      if (preview) preview.classList.remove('unread');
      
      loadChatThread(partnerId);
    });
  });

  // Open active thread if receiver parameter is passed in search query (e.g. ?newchat=ID)
  const urlParams = new URLSearchParams(window.location.search);
  const newChatPartnerId = urlParams.get('newchat');
  if (newChatPartnerId) {
    // Check if thread already exists in list
    let existingItem = document.querySelector(`.thread-item[data-partner-id="${newChatPartnerId}"]`);
    if (existingItem) {
      existingItem.click();
    } else {
      // Start a brand new blank thread conversation dynamically
      startBlankConversation(newChatPartnerId);
    }
  }

  // Load a chat thread history via AJAX
  async function loadChatThread(partnerId) {
    activePartnerId = partnerId;
    
    if (!chatContainer) return; // Not on the messaging center page
    
    chatBody.innerHTML = `
      <div style="display:flex; justify-content:center; align-items:center; height:100%; flex-direction:column; gap:10px;">
        <i class="fa-solid fa-circle-notch fa-spin text-emerald" style="font-size:24px;"></i>
        <p style="font-size:12px; color:var(--text-secondary);">Decrypting conversation logs...</p>
      </div>
    `;

    try {
      const res = await fetch(`/messages/thread/${partnerId}`);
      const data = await res.json();

      if (data.success) {
        // Configure Chat Header
        document.getElementById('chatPartnerName').innerText = data.partner.name;
        document.getElementById('chatPartnerRole').innerText = data.partner.role;
        document.getElementById('chatPartnerAvatar').src = data.partner.avatar;
        document.getElementById('chatPartnerCVLink').href = `/athlete/export-cv/${data.partner.id}`;
        
        // Only show CV download button if chatting with an athlete
        if (data.partner.role === 'athlete') {
          document.getElementById('chatPartnerCVLink').style.display = 'inline-flex';
        } else {
          document.getElementById('chatPartnerCVLink').style.display = 'none';
        }

        // Render historic messages
        chatBody.innerHTML = '';
        if (data.messages.length === 0) {
          chatBody.innerHTML = `
            <div style="display:flex; justify-content:center; align-items:center; height:100%; flex-direction:column; color:var(--text-muted);">
              <i class="fa-regular fa-comments" style="font-size:32px; margin-bottom:10px;"></i>
              <p style="font-size:12px;">This is the beginning of your recruiting discussion thread.</p>
            </div>
          `;
        } else {
          data.messages.forEach(msg => {
            // Check if current user is the sender
            const direction = parseInt(msg.sender_id) === activePartnerId ? 'received' : 'sent';
            renderChatBubble(msg, direction);
          });
          scrollToBottom();
        }
        
        // Inject recipient ID input inside form
        document.getElementById('chatReceiverId').value = partnerId;
        chatInput.disabled = false;
        chatForm.querySelector('button').disabled = false;
        chatInput.focus();

      }
    } catch (err) {
      console.error('Failed to load chat history:', err);
      chatBody.innerHTML = '<p class="alert-error text-center" style="margin:20px;">Could not retrieve messages.</p>';
    }
  }

  // Handle direct messaging submission form
  if (chatForm) {
    chatForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      
      const content = chatInput.value.trim();
      const receiverId = document.getElementById('chatReceiverId').value;
      
      if (content === '' || !receiverId) return;
      
      chatInput.value = '';

      // Instant preview optimistic render in UI
      const mockMsg = {
        sender_id: 'me',
        content: content,
        created_at: new Date().toISOString()
      };
      renderChatBubble(mockMsg, 'sent');
      scrollToBottom();

      try {
        const res = await fetch('/messages/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ receiverId, content })
        });
        const result = await res.json();
        
        if (result.success) {
          // Push websocket notification to recipient
          socket.emit('send_message', {
            sender_id: metaUserId ? 'active' : 'unknown', // Handled by session on server
            receiver_id: receiverId,
            content: content
          });

          // Update sidebar previews
          updateSidebarPreview(receiverId, content, false);
        }
      } catch (err) {
        console.error('AJAX message sending failed:', err);
      }
    });
  }

  // Helper: Create and append bubble elements inside Chat Body
  function renderChatBubble(msg, direction) {
    const bubbleContainer = document.createElement('div');
    bubbleContainer.className = `chat-bubble-container ${direction}`;

    const date = new Date(msg.created_at);
    const timeString = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    bubbleContainer.innerHTML = `
      <div class="chat-bubble">
        <p>${msg.content}</p>
        <div class="chat-bubble-time">${timeString}</div>
      </div>
    `;

    chatBody.appendChild(bubbleContainer);
  }

  // Start a new thread for contacts not previously in inbox thread lists
  async function startBlankConversation(partnerId) {
    // 1. Create a dummy sidebar element
    const list = document.querySelector('.threads-list');
    if (!list) return;

    // Retrieve name details via a quick profile scan
    try {
      const res = await fetch(`/messages/thread/${partnerId}`);
      const data = await res.json();
      
      if (data.success) {
        window.location.reload(); // Refreshing simplifies indexing
      }
    } catch (e) {}
  }

  // Helper: Update Sidebar Thread Preview Text
  function updateSidebarPreview(partnerId, content, isUnread) {
    const thread = document.querySelector(`.thread-item[data-partner-id="${partnerId}"]`);
    if (!thread) return;

    const preview = thread.querySelector('.thread-preview');
    if (preview) {
      preview.innerText = content;
      if (isUnread) preview.classList.add('unread');
    }

    const time = thread.querySelector('.thread-time');
    if (time) {
      time.innerText = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }

    // Move thread item to the absolute top of the list!
    const list = thread.parentNode;
    if (list) {
      list.insertBefore(thread, list.firstChild);
    }
  }

  // Trigger background audio alerts and navbar badge flashes
  function triggerBackgroundNotification(msg) {
    const bellIcon = document.getElementById('notiCount');
    if (bellIcon) {
      let count = parseInt(bellIcon.innerText) || 0;
      bellIcon.innerText = count + 1;
      bellIcon.style.display = 'flex';
    }
    
    // Play soft notification beep (standard browser synth fallback)
    try {
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.frequency.value = 880; // A5 pitch
      gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.15);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.15);
    } catch (e) {}
  }

  // Helper: Scroll chat box body to bottom
  function scrollToBottom() {
    if (chatBody) {
      chatBody.scrollTop = chatBody.scrollHeight;
    }
  }
});
