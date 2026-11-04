let isCurrentPlayer = false;
let webexUser = null;
const protocol = window.location.protocol === "https:"
    ? "wss:"
    : "ws:";

const socket = new WebSocket(
    `${protocol}//${window.location.host}`
);

socket.onopen = () => {
    console.log("Connected to server");
};


socket.onmessage = (event) => {
    const data = JSON.parse(event.data);

    if (data.type === "gameEnded") {
        document.getElementById("gameSection")
            .style.display = "none";

        document.getElementById("finalSection")
            .style.display = "block";

        const finalScores =
            document.getElementById("finalScores");

        finalScores.innerHTML = "";

        data.scores.forEach((player, index) => {
            const li = document.createElement("li");

            li.textContent =
                `${player.name}: ${player.score} points`;

            finalScores.appendChild(li);
        });
    }
        
    if (data.type === "voteAccepted") {
        document.getElementById("votingStatus")
            .textContent = "Vote submitted! Waiting for others...";
    }

    if (data.type === "roundRevealed") {
        document.getElementById("revealSection")
            .style.display = "block";

        const statements =
            document.querySelectorAll("#gameStatements button");

        statements.forEach(button => {
            button.disabled = true;
        });

        document.getElementById("correctAnswer")
            .textContent =
            `Statement ${data.lieIndex + 1} was the lie!`;

        const scoreList = document.getElementById("scoreList");
        scoreList.innerHTML = "";

        data.scores.forEach(player => {
            const li = document.createElement("li");
            li.textContent = `${player.name}: ${player.score} points`;
            scoreList.appendChild(li);
        });

        document.getElementById("votingStatus")
            .textContent = "Everyone has voted!";

        document.getElementById("nextRoundButton")
            .style.display = isCurrentPlayer ? "block" : "none";
    }


    if (data.type === "connected") {
        document.getElementById(
            "connectionStatus"
        ).textContent = data.message;
    }

    
    if (data.type === "players") {
        const playerList = document.getElementById("playerList");

        playerList.innerHTML = "";

        data.players.forEach((player) => {
            const li = document.createElement("li");

            li.textContent = `${player.name} - ${
                player.ready ? "Ready" : "Not ready"
            }`;

            playerList.appendChild(li);
        });
        
        const allReady =
            data.players.length >= 2 &&
            data.players.every(player => player.ready);

        document.getElementById("startGameButton")
            .style.display = allReady ? "block" : "none";

        document.getElementById("readyStatus")
            .textContent = allReady
                ? "All participants are ready!"
                : "Waiting for participants to submit...";

    }
    if (data.type === "statementsSubmitted") {
        document.getElementById("statementSection")
            .style.display = "none";

        document.getElementById("submissionStatus")
            .textContent = "Statements submitted! Waiting for other players...";
    }

    if (data.type === "error") {
        alert(data.message);
    }
    
    if (data.type === "roundStarted") {
        isCurrentPlayer = data.isCurrentPlayer;
        document.getElementById("lobbySection")
            .style.display = "none";

        document.getElementById("gameSection")
            .style.display = "block";

        document.getElementById("currentPlayer")
            .textContent = `${data.playerName}'s Turn`;

        const gameStatements =
            document.getElementById("gameStatements");

        gameStatements.innerHTML = "";

        document.getElementById("nextRoundButton")
            .style.display = "none";
   
        data.statements.forEach((statement, index) => {
            const li = document.createElement("li");

            const button = document.createElement("button");
            button.textContent = statement;

            if (data.isCurrentPlayer) {
                button.disabled = true;
            }

            button.addEventListener("click", () => {
                if (socket.readyState !== WebSocket.OPEN) return;

                socket.send(JSON.stringify({
                    type: "vote",
                    voteIndex: index
                }));

                // Prevent repeated clicking while waiting
                // for confirmation from the server.
                gameStatements.querySelectorAll("button")
                    .forEach(btn => btn.disabled = true);
            });

            li.appendChild(button);
            gameStatements.appendChild(li);
        });

        document.getElementById("votingStatus").textContent =
            data.isCurrentPlayer
                ? "It's your turn! Wait for everyone to vote."
                : "Select the statement you think is the lie.";

        document.getElementById("revealSection")
            .style.display = "none";
            
    }


};


socket.onclose = () => {
    console.log("Disconnected from server");
};

const joinButton = document.getElementById("joinButton");
const playerName = document.getElementById("playerName");

const joinSection = document.getElementById("joinSection");
const lobbySection = document.getElementById("lobbySection");

joinButton.addEventListener("click", () => {
    const name = webexUser?.displayName ||
        playerName.value.trim();

    if (name === "") {
        alert("Please enter your name");
        return;
    }

    socket.send(JSON.stringify({
        type: "join",
        name: name
    }));

    joinSection.style.display = "none";
    lobbySection.style.display = "block";

    console.log("Player joined:", name);
});


const submitButton = document.getElementById("submitStatements");

submitButton.addEventListener("click", () => {
    const statements = [
        document.getElementById("statement1").value.trim(),
        document.getElementById("statement2").value.trim(),
        document.getElementById("statement3").value.trim()
    ];

    const lieIndex = Number(
        document.getElementById("lieSelect").value
    );

    if (statements.some(s => s === "")) {
        alert("Please fill in all three statements");
        return;
    }

    if (socket.readyState !== WebSocket.OPEN) {
        alert("Not connected to the server");
        return;
    }

    socket.send(JSON.stringify({
        type: "submitStatements",
        statements: statements,
        lieIndex: lieIndex
    }));
});


const startGameButton =
    document.getElementById("startGameButton");

startGameButton.addEventListener("click", () => {
    console.log("click")
    if (socket.readyState !== WebSocket.OPEN) {
        alert("Not connected to the server");
        return;
    }

    socket.send(JSON.stringify({
        type: "startGame"
    }));
});
const nextRoundButton =
    document.getElementById("nextRoundButton");

nextRoundButton.addEventListener("click", () => {
    if (socket.readyState !== WebSocket.OPEN) return;

    socket.send(JSON.stringify({
        type: "nextRound"
    }));
});


async function initialiseWebex() {
    if (!window.webex?.Application) {
        console.log("Webex SDK unavailable");
        return;
    }

    try {
        const webexApp = new window.webex.Application();

        await webexApp.onReady();

        console.log("Webex SDK ready");

        const user = webexApp.application.states.user;

        console.log("Webex user:", user);

        if (user?.displayName) {
            webexUser = user;

            document.getElementById("playerName").value =
                user.displayName;

            document.getElementById("playerName").readOnly = true;
        }

    } catch (error) {
        console.error("Webex initialisation failed:", error);
    }
}

initialiseWebex();
