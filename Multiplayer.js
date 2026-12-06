
(function () {
    // ==========================================
    // PHOTON SETTINGS
    // ==========================================

    const APP_ID = "72a21152-efcd-4ed3-99f5-8deac6b72cdf";
    const APP_VERSION = "1.0";
    const REGION = "eu";

    const SDK_URL =
        "https://losowekonto9990.github.io/turbowarpphoton/photon.min.js";

    const MAX_PLAYERS = 20;
    const POSITION_EVENT = 1;

    // ==========================================
    // INTERNAL VARIABLES
    // ==========================================

    let client = null;
    let status = "Not connected";
    let lastError = "";
    let currentRoom = "";

    let remotePlayers = {};

    let sdkPromise = null;

    // ==========================================
    // LOAD PHOTON SDK
    // ==========================================

    function loadPhotonSDK() {
        if (window.Photon) {
            return Promise.resolve();
        }

        if (sdkPromise) {
            return sdkPromise;
        }

        sdkPromise = new Promise((resolve, reject) => {
            const script = document.createElement("script");

            script.src = SDK_URL;

            script.onload = () => {
                if (
                    window.Photon &&
                    window.Photon.LoadBalancing &&
                    window.Photon.LoadBalancing.LoadBalancingClient
                ) {
                    resolve();
                } else {
                    reject(
                        new Error(
                            "Photon SDK loaded, but Realtime API was not found."
                        )
                    );
                }
            };

            script.onerror = () => {
                reject(new Error("Could not load Photon SDK."));
            };

            document.head.appendChild(script);
        });

        return sdkPromise;
    }

    // ==========================================
    // TURBOWARP EXTENSION
    // ==========================================

    class MultiplayerExtension {

        getInfo() {
            return {
                id: "photonmultiplayer",
                name: "Photon Multiplayer",

                blocks: [

                    {
                        opcode: "connect",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "connect to Photon Cloud"
                    },

                    {
                        opcode: "joinRoom",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "join or create room [ROOM]",
                        arguments: {
                            ROOM: {
                                type: Scratch.ArgumentType.STRING,
                                defaultValue: "my-room"
                            }
                        }
                    },

                    {
                        opcode: "leaveRoom",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "leave room"
                    },

                    {
                        opcode: "sendPosition",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "send position x [X] y [Y]",
                        arguments: {
                            X: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            },
                            Y: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            }
                        }
                    },

                    {
                        opcode: "getRemotePlayers",
                        blockType: Scratch.BlockType.REPORTER,
                        text: "remote players (JSON)"
                    },

                    {
                        opcode: "getStatus",
                        blockType: Scratch.BlockType.REPORTER,
                        text: "connection status"
                    },

                    {
                        opcode: "getPlayerCount",
                        blockType: Scratch.BlockType.REPORTER,
                        text: "players in room"
                    },

                    {
                        opcode: "getLastError",
                        blockType: Scratch.BlockType.REPORTER,
                        text: "last Photon error"
                    }
                ]
            };
        }

        // ======================================
        // CONNECT TO PHOTON CLOUD
        // ======================================

        async connect() {

            if (client) {
                status = "Already connected or connecting";
                return;
            }

            if (
                !APP_ID ||
                APP_ID === "PASTE_YOUR_PHOTON_APP_ID_HERE"
            ) {
                status = "Missing Photon App ID";
                lastError = "Edit APP_ID in Multiplayer.js";
                return;
            }

            try {
                status = "Loading Photon SDK";
                lastError = "";

                await loadPhotonSDK();

                client =
                    new Photon.LoadBalancing.LoadBalancingClient(
                        1,
                        APP_ID,
                        APP_VERSION
                    );

                // Connection state updates

                client.onStateChange = (state) => {
                    const stateName =
                        Photon.LoadBalancing.LoadBalancingClient
                            .StateToName(state);

                    status = stateName || "State " + state;
                };

                // Connection errors

                client.onError = (errorCode, errorMessage) => {
                    lastError =
                        errorCode + ": " + errorMessage;

                    status = "Connection error";
                };

                // Successfully joined a room

                client.onJoinRoom = () => {
                    status = "Joined room: " + currentRoom;
                    remotePlayers = {};
                };

                // Another player joins

                client.onActorJoin = (actor) => {
                    status = "Player joined";
                };

                // Another player leaves

                client.onActorLeave = (actor) => {
                    if (actor && actor.actorNr !== undefined) {
                        delete remotePlayers[actor.actorNr];
                    }

                    status = "Player left";
                };

                // Receive position updates

                client.onEvent = (code, content, actorNr) => {

                    if (code !== POSITION_EVENT) {
                        return;
                    }

                    if (!content || actorNr === undefined) {
                        return;
                    }

                    const x = Number(content.x);
                    const y = Number(content.y);

                    if (
                        !Number.isFinite(x) ||
                        !Number.isFinite(y)
                    ) {
                        return;
                    }

                    remotePlayers[actorNr] = {
                        actorId: actorNr,
                        x: x,
                        y: y
                    };
                };

                status = "Connecting to Photon Cloud";

                const started =
                    client.connectToRegionMaster(REGION);

                if (!started) {
                    status = "Could not start connection";
                    lastError = "Photon rejected the connection request";
                    client = null;
                }

            } catch (error) {
                status = "Connection failed";
                lastError = String(error);
                client = null;
            }
        }

        // ======================================
        // JOIN OR CREATE ROOM
        // ======================================

        joinRoom(args) {

            if (!client) {
                lastError = "Connect to Photon first";
                return;
            }

            if (!client.isInLobby()) {
                lastError = "Waiting for Photon lobby connection";
                return;
            }

            const room = String(args.ROOM).trim();

            if (!room) {
                lastError = "Room name cannot be empty";
                return;
            }

            currentRoom = room;
            remotePlayers = {};

            status = "Joining room";

            const started = client.joinRoom(
                room,
                {
                    createIfNotExists: true
                },
                {
                    maxPlayers: MAX_PLAYERS,
                    isVisible: true,
                    isOpen: true
                }
            );

            if (!started) {
                status = "Could not join room";
                lastError = "Photon rejected the room request";
            }
        }

        // ======================================
        // LEAVE ROOM
        // ======================================

        leaveRoom() {

            if (client && client.isJoinedToRoom()) {
                client.leaveRoom();
            }

            remotePlayers = {};
            currentRoom = "";
            status = "Leaving room";
        }

        // ======================================
        // SEND PLAYER POSITION
        // ======================================

        sendPosition(args) {

            if (!client || !client.isJoinedToRoom()) {
                return;
            }

            const x = Number(args.X);
            const y = Number(args.Y);

            if (
                !Number.isFinite(x) ||
                !Number.isFinite(y)
            ) {
                return;
            }

            client.raiseEvent(
                POSITION_EVENT,
                {
                    x: x,
                    y: y
                },
                {
                    receivers:
                        Photon.LoadBalancing.Constants.ReceiverGroup.Others
                }
            );
        }

        // ======================================
        // GET REMOTE PLAYERS
        // ======================================

        getRemotePlayers() {
            return JSON.stringify(
                Object.values(remotePlayers)
            );
        }

        // ======================================
        // REPORTERS
        // ======================================

        getStatus() {
            return status;
        }

        getPlayerCount() {

            if (!client || !client.isJoinedToRoom()) {
                return 0;
            }

            return client.myRoomActorCount();
        }

        getLastError() {
            return lastError;
        }
    }

    // Register the extension

    Scratch.extensions.register(
        new MultiplayerExtension()
    );

})();

        new MultiplayerExtension()
    );

})();
