const express = require("express");
const http = require("http");
const WebSocket = require("ws");
const path = require("path");

const app = express();
const server = http.createServer(app);

const wss = new WebSocket.Server({ server });

app.use(express.static(__dirname));

wss.on("connection", (socket) => {
    
});
const players = new Map();

let gameStarted = false;
let currentPlayerIndex = 0;
let votes = new Map();
let roundRevealed = false;
let turnOrder = [];

wss.on("connection", (socket) => {
    console.log("A participant connected");

    socket.send(JSON.stringify({
        type: "connected",
        message: "Connected to the game server"
    }));

    socket.on("message", (message) => {
        const data = JSON.parse(message.toString());

        if (data.type === "join") {

            if (gameStarted) {
                socket.send(JSON.stringify({
                    type: "error",
                    message: "A game is already in progress"
                }));
                return;
            }

            const name = data.name?.trim();

            if (!name || name.length > 40) return;
            players.set(socket, {
                name: name,
                statements: null,
                lieIndex: null,
                ready: false
            });

            broadcastPlayers();
        }
        
        if (data.type === "submitStatements") {
            const player = players.get(socket);

            if (!player || player.ready || gameStarted) return;

            const statements = data.statements;
            const lieIndex = data.lieIndex;

            if (
                !Array.isArray(statements) ||
                statements.length !== 3 ||
                !statements.every(
                    (s) => typeof s === "string" &&
                        s.trim().length > 0 &&
                        s.length <= 200
                ) ||
                !Number.isInteger(lieIndex) ||
                lieIndex < 0 ||
                lieIndex > 2
            ) {
                socket.send(JSON.stringify({
                    type: "error",
                    message: "Invalid statements"
                }));
                return;
            }

            player.statements = statements.map(s => s.trim());
            player.lieIndex = lieIndex;
            player.ready = true;

            socket.send(JSON.stringify({
                type: "statementsSubmitted"
            }));

            broadcastPlayers();
        }

        
        if (data.type === "startGame") {
            console.log("began")
            const allPlayers = Array.from(players.values());

            const allReady =
                allPlayers.length >= 2 &&
                allPlayers.every(player => player.ready);

            if (gameStarted || !allReady) {
                return;
            }

            gameStarted = true;
            currentPlayerIndex = 0;
            turnOrder = Array.from(players.keys());

            startRound();
        }
        
        if (data.type === "vote") {
            if (!gameStarted || roundRevealed) return;

            
            const currentSocket = turnOrder[currentPlayerIndex];

            if (!currentSocket || !players.has(currentSocket)) {
                return;
            }


            // The current player cannot vote.
            if (socket === currentSocket) return;

            // Each participant can only vote once.
            if (votes.has(socket)) return;

            // Validate the selected statement.
            if (
                !Number.isInteger(data.voteIndex) ||
                data.voteIndex < 0 ||
                data.voteIndex > 2
            ) return;

            // Only joined participants can vote.
            if (!players.has(socket)) return;

            votes.set(socket, data.voteIndex);

            socket.send(JSON.stringify({
                type: "voteAccepted"
            }));

            const requiredVotes = players.size - 1;

            if (votes.size === requiredVotes) {
                revealAnswer();
            }
        }
        
        
        if (data.type === "nextRound") {
            if (!gameStarted || !roundRevealed) return;

            const currentSocket = turnOrder[currentPlayerIndex];

            if (socket !== currentSocket) return;

            roundRevealed = false;
            advanceRound();
        }


    });

    
    socket.on("close", () => {
        const wasPlayer = players.delete(socket);

        if (!wasPlayer) return;

        votes.delete(socket);
        broadcastPlayers();

        if (!gameStarted) return;

        const currentSocket = turnOrder[currentPlayerIndex];

        // If the current player leaves, skip their turn.
        if (socket === currentSocket) {
            advanceRound();
            return;
        }

        // If someone leaves during voting,
        // check whether all remaining players voted.
        if (!roundRevealed) {
            const requiredVotes = players.size - 1;

            if (votes.size >= requiredVotes) {
                revealAnswer();
            }
        }
    });

});




function startRound() {
    const currentSocket = turnOrder[currentPlayerIndex];

    if (!currentSocket || !players.has(currentSocket)) {
        advanceRound();
        return;
    }

    const currentPlayer = players.get(currentSocket);

    votes.clear();
    roundRevealed = false;

    wss.clients.forEach(client => {
        if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify({
                type: "roundStarted",
                playerName: currentPlayer.name,
                statements: currentPlayer.statements,
                isCurrentPlayer: client === currentSocket
            }));
        }
    });
}


function advanceRound() {
    currentPlayerIndex++;

    while (
        currentPlayerIndex < turnOrder.length &&
        !players.has(turnOrder[currentPlayerIndex])
    ) {
        currentPlayerIndex++;
    }

    if (currentPlayerIndex >= turnOrder.length) {
        endGame();
    } else {
        startRound();
    }
}




function broadcastPlayers() {
    const playerList = Array.from(players.values()).map(
        (player) => ({
            name: player.name,
            ready: player.ready
        })
    );

    const message = JSON.stringify({
        type: "players",
        players: playerList
    });

    wss.clients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN) {
            client.send(message);
        }
    });
}


function revealAnswer() {
    if (roundRevealed) return;

    roundRevealed = true;

    const currentSocket = turnOrder[currentPlayerIndex];
    const currentPlayer = players.get(currentSocket);

    if (!currentPlayer) return;

    const correctAnswer = currentPlayer.lieIndex;

    for (const [socket, voteIndex] of votes) {
        if (voteIndex === correctAnswer) {
            const player = players.get(socket);

            if (player) {
                player.score = (player.score || 0) + 1;
            }
        }
    }

    const scores = Array.from(players.values()).map(player => ({
        name: player.name,
        score: player.score || 0
    }));

    const message = JSON.stringify({
        type: "roundRevealed",
        lieIndex: correctAnswer,
        scores: scores
    });

    wss.clients.forEach(client => {
        if (client.readyState === WebSocket.OPEN) {
            client.send(message);
        }
    });
}

function endGame() {
    gameStarted = false;

    const scores = Array.from(players.values())
        .map(player => ({
            name: player.name,
            score: player.score || 0
        }))
        .sort((a, b) => b.score - a.score);

    const message = JSON.stringify({
        type: "gameEnded",
        scores: scores
    });

    wss.clients.forEach(client => {
        if (client.readyState === WebSocket.OPEN) {
            client.send(message);
        }
    });
}


server.listen(3000, () => {
    console.log("Server running at http://localhost:3000");
});