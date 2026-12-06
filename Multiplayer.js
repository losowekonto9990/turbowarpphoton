
(function (Scratch) {
  'use strict';

  if (!Scratch.extensions.unsandboxed) {
    throw new Error('Enable Run extension without sandbox!');
  }

  let client = null;
  let status = 'Disconnected';

  const players = {};
  const POSITION_EVENT = 1;

  class PhotonMultiplayer {
    getInfo() {
      return {
        id: 'photonmulti',
        name: 'Photon Multiplayer',
        color1: '#7045C4',
        color2: '#5935A5',
        blocks: [
          {
            opcode: 'connect',
            blockType: Scratch.BlockType.COMMAND,
            text: 'connect with App ID [APP]',
            arguments: {
              APP: { type: Scratch.ArgumentType.STRING }
            }
          },
          {
            opcode: 'join',
            blockType: Scratch.BlockType.COMMAND,
            text: 'join room [ROOM]',
            arguments: {
              ROOM: { type: Scratch.ArgumentType.STRING }
            }
          },
          {
            opcode: 'sendPosition',
            blockType: Scratch.BlockType.COMMAND,
            text: 'send position X [X] Y [Y]',
            arguments: {
              X: { type: Scratch.ArgumentType.NUMBER },
              Y: { type: Scratch.ArgumentType.NUMBER }
            }
          },
          {
            opcode: 'playerCount',
            blockType: Scratch.BlockType.REPORTER,
            text: 'remote player count'
          },
          {
            opcode: 'playerID',
            blockType: Scratch.BlockType.REPORTER,
            text: 'remote player ID at [INDEX]',
            arguments: {
              INDEX: { type: Scratch.ArgumentType.NUMBER }
            }
          },
          {
            opcode: 'playerX',
            blockType: Scratch.BlockType.REPORTER,
            text: 'remote player X for ID [ID]',
            arguments: {
              ID: { type: Scratch.ArgumentType.STRING }
            }
          },
          {
            opcode: 'playerY',
            blockType: Scratch.BlockType.REPORTER,
            text: 'remote player Y for ID [ID]',
            arguments: {
              ID: { type: Scratch.ArgumentType.STRING }
            }
          },
          {
            opcode: 'myID',
            blockType: Scratch.BlockType.REPORTER,
            text: 'my player ID'
          },
          {
            opcode: 'getStatus',
            blockType: Scratch.BlockType.REPORTER,
            text: 'connection status'
          },
          {
            opcode: 'disconnect',
            blockType: Scratch.BlockType.COMMAND,
            text: 'disconnect from Photon'
          }
        ]
      };
    }

    async connect(args) {
      if (client) return;

      status = 'Loading SDK';

      try {
        if (!window.Photon) {
          await new Promise((resolve, reject) => {
            const script = document.createElement('script');

            script.src =
              'http://localhost:8000/photon.min.js';

            script.onload = resolve;
            script.onerror = () => reject(
              new Error('Could not load photon.min.js')
            );

            document.head.appendChild(script);
          });
        }

        const Photon = window.Photon;
        const LBC = Photon.LoadBalancing.LoadBalancingClient;

        if (!LBC) {
          throw new Error('Realtime SDK was not found');
        }

        const newClient = new LBC(
          Photon.ConnectionProtocol.Wss,
          String(args.APP).trim(),
          '1.0'
        );

        client = newClient;
        status = 'Connecting';

        client.onStateChange = function (state) {
          status = LBC.StateToName(state) || String(state);
        };

        client.onError = function (code, message) {
          status = 'Error: ' + message;
        };

        client.onOperationResponse = function (
          errorCode, errorMessage
        ) {
          if (errorCode !== 0) {
            status = 'Error: ' + errorMessage;
          }
        };

        client.onJoinRoom = function () {
          status = 'In room';

          Object.keys(players).forEach(id => {
            delete players[id];
          });

          const actors = client.myRoomActors();
          const myID = client.myActor().actorNr;

          Object.keys(actors).forEach(id => {
            if (Number(id) !== myID) {
              players[id] = { x: 0, y: 0 };
            }
          });
        };

        client.onActorJoin = function (actor) {
          const id = String(actor.actorNr);

          if (actor.actorNr !== client.myActor().actorNr) {
            players[id] = { x: 0, y: 0 };
          }
        };

        client.onActorLeave = function (actor) {
          delete players[String(actor.actorNr)];
        };

        client.onEvent = function (code, data, actorNr) {
          if (code !== POSITION_EVENT || !data) return;

          if (actorNr === client.myActor().actorNr) return;

          const x = Number(data.x);
          const y = Number(data.y);

          if (!Number.isFinite(x) || !Number.isFinite(y)) return;

          const id = String(actorNr);

          if (!players[id]) {
            players[id] = { x: 0, y: 0 };
          }

          players[id].x = x;
          players[id].y = y;
        };

        const started = client.connectToRegionMaster('EU');

        if (!started) {
          status = 'Could not start connection';
          client = null;
        }

      } catch (error) {
        status = 'Error: ' + error.message;
        client = null;
      }
    }

    join(args) {
      if (!client || !client.isConnectedToMaster()) {
        status = 'Not connected to master';
        return;
      }

      const roomName = String(args.ROOM).trim();

      if (!roomName) {
        status = 'Room name is empty';
        return;
      }

      const started = client.joinRoom(
        roomName,
        { createIfNotExists: true },
        {
          maxPlayers: 20,
          isVisible: true,
          isOpen: true
        }
      );

      if (!started) {
        status = 'Could not start joining room';
      } else {
        status = 'Joining room';
      }
    }

    sendPosition(args) {
      if (!client || !client.isJoinedToRoom()) return;

      client.raiseEvent(
        POSITION_EVENT,
        {
          x: Number(args.X),
          y: Number(args.Y)
        },
        {
          receivers:
            Photon.LoadBalancing.Constants.ReceiverGroup.Others
        }
      );
    }

    playerCount() {
      return Object.keys(players).length;
    }

    playerID(args) {
      const ids = Object.keys(players).sort(
        (a, b) => Number(a) - Number(b)
      );

      const index = Math.floor(Number(args.INDEX)) - 1;

      return ids[index] || '';
    }

    playerX(args) {
      const p = players[String(args.ID)];
      return p ? p.x : 0;
    }

    playerY(args) {
      const p = players[String(args.ID)];
      return p ? p.y : 0;
    }

    myID() {
      if (!client || !client.isJoinedToRoom()) return '';
      return String(client.myActor().actorNr);
    }

    getStatus() {
      return status;
    }

    disconnect() {
      if (client) {
        client.disconnect();
        client = null;
      }

      Object.keys(players).forEach(id => delete players[id]);
      status = 'Disconnected';
    }
  }

  Scratch.extensions.register(new PhotonMultiplayer());

})(Scratch);
