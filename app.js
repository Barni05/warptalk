const { createApp, ref, reactive, watch, nextTick, onMounted } = Vue;

const FormattedText = {
  props: ["text"],
  setup(props) {
    const parseTokens = (text) => {
      if (!text) return [];
      return text.split(/(\*\*.*?\*\*|__.*?__|\*.*?\*)/g).map((part) => {
        if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
          return { tag: "strong", content: part.slice(2, -2) };
        }
        if (part.startsWith("__") && part.endsWith("__") && part.length > 4) {
          return { tag: "u", content: part.slice(2, -2) };
        }
        if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
          return { tag: "em", content: part.slice(1, -1) };
        }
        return { tag: "span", content: part };
      });
    };
    return { parseTokens };
  },
  template: `
    <template v-for="(token, i) in parseTokens(text)" :key="i">
      <strong v-if="token.tag === 'strong'">{{ token.content }}</strong>
      <u v-else-if="token.tag === 'u'">{{ token.content }}</u>
      <em v-else-if="token.tag === 'em'">{{ token.content }}</em>
      <span v-else>{{ token.content }}</span>
    </template>
  `
};

const ChatSlot = {
  components: { FormattedText },
  props: ["slotId", "roomName", "roomState"],
  emits: ["drop-room", "send-message"],
  setup(props, { emit }) {
    const isDragOver = ref(false);
    const draft = ref("");
    const messagesBox = ref(null);

    const handleDrop = (e) => {
      isDragOver.value = false;
      const droppedRoom = e.dataTransfer.getData("text/plain");
      if (droppedRoom) {
        emit("drop-room", droppedRoom, props.slotId);
      }
    };

    const submitMessage = () => {
      if (!draft.value || !props.roomName) return;
      emit("send-message", props.slotId, draft.value);
      draft.value = "";
    };

    watch(
      () => props.roomState?.messages.length,
      async () => {
        await nextTick();
        if (messagesBox.value) {
          messagesBox.value.scrollTop = messagesBox.value.scrollHeight;
        }
      }
    );

    return { isDragOver, draft, messagesBox, handleDrop, submitMessage };
  },
  template: `
    <section
      class="wt-slot d-flex gap-2 p-2 flex-grow-1 h-100 overflow-hidden"
      :class="{ 'drag-over': isDragOver }"
      @dragover.prevent="isDragOver = true"
      @dragleave="isDragOver = false"
      @drop.prevent="handleDrop"
    >
      <div class="d-flex flex-column gap-2 flex-grow-1 overflow-hidden">
        <header class="wt-panel p-2">
          <div class="wt-header-pill py-2 text-center">
            {{ roomName ? 'Room: ' + roomName : 'Room ' + slotId + ' Header / Details' }}
          </div>
        </header>

        <div ref="messagesBox" class="wt-panel p-2 flex-grow-1 overflow-auto text-center">
          <div v-if="!roomName" class="h-100 d-flex align-items-center justify-content-center opacity-75">
            Drag a room here to start chatting
          </div>
          <template v-else>
            <p
              v-for="msg in roomState?.messages || []"
              :key="msg.id"
              class="my-1"
              :class="msg.type === 'system' ? 'fst-italic' : 'text-break'"
            >
              <template v-if="msg.type === 'system'">{{ msg.text }}</template>
              <template v-else>
                <strong>{{ msg.sender }}:</strong> <formatted-text :text="msg.text"></formatted-text>
              </template>
            </p>
          </template>
        </div>

        <form @submit.prevent="submitMessage" class="wt-panel p-2">
          <div class="text-center small fw-bold mb-1">Message Input Bar</div>
          <div class="input-group input-group-sm">
            <input
              v-model.trim="draft"
              type="text"
              class="form-control wt-input"
              :disabled="!roomName"
              :placeholder="roomName ? 'Type **bold**, __underline__, *italic*...' : 'Drop a room above first...'"
            >
            <button type="submit" class="btn wt-btn px-3" :disabled="!roomName">send</button>
          </div>
        </form>

        <div class="wt-panel wt-media-box p-2 text-center overflow-auto">
          <div class="small fw-bold">Media &amp; Links View</div>
        </div>
      </div>

      <aside class="wt-panel wt-participants p-2 d-flex flex-column overflow-hidden">
        <h3 class="wt-sub-header py-1 mb-2 text-center">Participants</h3>
        <ul class="list-unstyled overflow-auto flex-grow-1 text-center mb-0">
          <li
            v-for="client in roomState?.participants || []"
            :key="client.nickname"
            class="py-1 text-truncate"
            :class="{ 'wt-registered': client.registered }"
          >
            {{ client.nickname }}
          </li>
        </ul>
      </aside>
    </section>
  `
};

createApp({
  components: { ChatSlot },
  setup() {
    const wt = new WarpTalk("wss", "warp.cs.au.dk/talk/");
    const rooms = ref([]);
    const user = reactive({ name: "Guest", registered: false });
    const slots = reactive({ 1: null, 2: null });
    const roomData = reactive({});

    const roomObjects = {};
    const initializedRooms = new Set();

    const onConnected = () => {
      rooms.value = [...wt.availableRooms];

      window.send = (msg) => {
        const activeRoom = slots[1];
        if (activeRoom && roomObjects[activeRoom]) {
          roomObjects[activeRoom].send(msg);
        }
      };

      window.login = async (username, password) => {
        await wt.login(username, password);
        user.name = username;
        user.registered = true;
      };

      window.logout = () => {
        wt.logout();
        user.name = "Guest";
        user.registered = false;
      };
    };

    onMounted(() => {
      wt.isLoggedIn((loggedIn) => {
        if (loggedIn) {
          wt.connect(onConnected);
          user.name = "Registered User";
          user.registered = true;
        } else {
          const nickname = prompt("What's your nickname?") || "Guest";
          wt.connect(onConnected, nickname);
          user.name = nickname;
          user.registered = false;
        }
      });
    });

    const toggleAuth = async () => {
      if (user.registered) {
        wt.logout();
        user.name = "Guest";
        user.registered = false;
      } else {
        const username = prompt("Enter your registered nickname:");
        if (!username) return;
        const password = prompt("Enter your password:");
        if (!password) return;
        await wt.login(username, password);
        user.name = username;
        user.registered = true;
      }
    };

    const onDragStart = (e, roomName) => {
      e.dataTransfer.setData("text/plain", roomName);
      e.dataTransfer.effectAllowed = "move";
    };

    const getSlotBadge = (roomName) => {
      if (slots[1] === roomName && slots[2] === roomName) return "1 & 2";
      if (slots[1] === roomName) return "1";
      if (slots[2] === roomName) return "2";
      return null;
    };

    const assignRoomToSlot = (roomName, slotId) => {
      const oldRoomName = slots[slotId];
      const otherSlotId = slotId === 1 ? 2 : 1;

      if (oldRoomName && oldRoomName !== roomName && slots[otherSlotId] !== oldRoomName) {
        wt.leave(oldRoomName);
        initializedRooms.delete(oldRoomName);
        delete roomObjects[oldRoomName];
      }

      const joinedRoom = wt.join(roomName);
      roomObjects[roomName] = joinedRoom;
      slots[slotId] = roomName;

      if (!roomData[roomName]) {
        roomData[roomName] = { messages: [], participants: [] };
      }
      roomData[roomName].participants = [...(joinedRoom.clients || [])];

      if (!initializedRooms.has(roomName)) {
        initializedRooms.add(roomName);

        joinedRoom.onMessage((room, msg) => {
          roomData[room.name].messages.push({
            id: `${Date.now()}-${Math.random()}`,
            type: "chat",
            sender: msg.sender,
            text: msg.message
          });
        });

        joinedRoom.onJoin((room, nickname) => {
          roomData[room.name].participants = [...(room.clients || [])];
          roomData[room.name].messages.push({
            id: `${Date.now()}-${Math.random()}`,
            type: "system",
            text: `${nickname} joined ${room.name}`
          });
        });

        joinedRoom.onLeave((room, nickname) => {
          roomData[room.name].participants = roomData[room.name].participants.filter(
            (c) => c.nickname !== nickname
          );
          roomData[room.name].messages.push({
            id: `${Date.now()}-${Math.random()}`,
            type: "system",
            text: `${nickname} left ${room.name}`
          });
        });
      }
    };

    const sendMessage = (slotId, text) => {
      const roomName = slots[slotId];
      if (roomName && roomObjects[roomName]) {
        roomObjects[roomName].send(text);
      }
    };

    return {
      rooms,
      user,
      slots,
      roomData,
      toggleAuth,
      onDragStart,
      getSlotBadge,
      assignRoomToSlot,
      sendMessage
    };
  }
}).mount("#app");