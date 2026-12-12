package br.jus.tjrs.ditic.mudancas;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.time.LocalDate;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** Regras, permissões e custo pela API, com o banco H2 carregado com os catálogos do script. */
@SpringBootTest
@AutoConfigureMockMvc
class ApiTest {

    private static final String SENHA_ADMIN = "senha-do-admin";
    private static final AtomicInteger SEQ = new AtomicInteger();

    @Autowired
    MockMvc mvc;

    MockHttpSession admin;

    @BeforeEach
    void entrarComoAdmin() throws Exception {
        MvcResult r = mvc.perform(json(post("/api/login"), "{\"usuario\":\"admin\",\"senha\":\"" + SENHA_ADMIN + "\"}")).andReturn();
        if (r.getResponse().getStatus() != 200) {
            r = mvc.perform(json(post("/api/login"), "{\"usuario\":\"admin\",\"senha\":\"admin-inicial\"}")).andReturn();
            assertThat(r.getResponse().getStatus()).isEqualTo(200);
            assertThat((Boolean) JsonPath.read(r.getResponse().getContentAsString(), "$.deveTrocarSenha")).isTrue();
            MockHttpSession s = (MockHttpSession) r.getRequest().getSession();
            assertThat(status(get("/api/mudancas"), s)).as("antes de criar a senha, só a troca de senha").isEqualTo(403);
            assertThat(status(json(post("/api/conta/senha"), "{\"atual\":\"admin-inicial\",\"nova\":\"" + SENHA_ADMIN + "\"}"), s)).isEqualTo(200);
            r = mvc.perform(json(post("/api/login"), "{\"usuario\":\"admin\",\"senha\":\"" + SENHA_ADMIN + "\"}")).andReturn();
        }
        admin = (MockHttpSession) r.getRequest().getSession();
    }

    @Test
    void semLoginSoConsulta() throws Exception {
        MockHttpSession tec = novoTecnico();
        String id = criar(tec, LocalDate.now().plusDays(2).toString(), "Canoas");
        // a lista, o card e os catálogos abrem para consulta
        assertThat(mvc.perform(get("/api/mudancas")).andReturn().getResponse().getStatus()).isEqualTo(200);
        assertThat(mvc.perform(get("/api/mudancas/" + id)).andReturn().getResponse().getStatus()).isEqualTo(200);
        assertThat(mvc.perform(get("/api/catalogos")).andReturn().getResponse().getStatus()).isEqualTo(200);
        assertThat(mvc.perform(get("/index.html")).andReturn().getResponse().getStatus()).isEqualTo(200);
        assertThat(mvc.perform(get("/favicon.svg")).andReturn().getResponse().getStatus()).isEqualTo(200);
        // as pessoas aparecem sem o usuário e sem a situação do acesso
        String ps = mvc.perform(get("/api/pessoas")).andReturn().getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
        assertThat((List<Object>) JsonPath.read(ps, "$[*].login")).allMatch(java.util.Objects::isNull);
        assertThat((List<Object>) JsonPath.read(ps, "$[*].ultimoAcesso")).allMatch(java.util.Objects::isNull);
        // o resto exige login
        assertThat(mvc.perform(get("/api/mudancas/" + id + "/custo")).andReturn().getResponse().getStatus()).isEqualTo(401);
        assertThat(mvc.perform(get("/api/precos")).andReturn().getResponse().getStatus()).isEqualTo(401);
        assertThat(mvc.perform(get("/api/lixeira")).andReturn().getResponse().getStatus()).isEqualTo(401);
        assertThat(mvc.perform(json(post("/api/mudancas"), "{}")).andReturn().getResponse().getStatus()).isEqualTo(401);
        assertThat(mvc.perform(json(put("/api/mudancas/" + id + "/ticket"), "{\"numero\":\"1234567\"}")).andReturn().getResponse().getStatus()).isEqualTo(401);
        assertThat(mvc.perform(post("/api/mudancas/" + id + "/visto").with(csrf())).andReturn().getResponse().getStatus()).isEqualTo(401);
    }

    @Test
    void contaInicialSeChamaAdministrador() throws Exception {
        String s = body(get("/api/sessao"), admin);
        assertThat((String) JsonPath.read(s, "$.nome")).isEqualTo("Administrador");
        assertThat((String) JsonPath.read(s, "$.perfil")).isEqualTo("COORDENADOR");
    }

    @Test
    void alteracaoSemTokenCsrfERecusada() throws Exception {
        int st = mvc.perform(post("/api/mudancas").session(admin).contentType(MediaType.APPLICATION_JSON).content("{}")).andReturn().getResponse().getStatus();
        assertThat(st).isEqualTo(403);
    }

    @Test
    void catalogosEPrecosVemDoBanco() throws Exception {
        String cat = body(get("/api/catalogos"), admin);
        assertThat((List<?>) JsonPath.read(cat, "$.locais")).hasSize(177);
        assertThat((List<String>) JsonPath.read(cat, "$.empresas[*].nome")).containsExactly("CADI", "CDS", "Selbetti", "WECOM");
        assertThat((List<String>) JsonPath.read(cat, "$.empresas[?(@.nome=='WECOM')].servicos[*]")).containsExactly("Instalação", "Realocação", "Infraestrutura");
        String pr = body(get("/api/precos"), admin);
        assertThat((List<String>) JsonPath.read(pr, "$.regioes")).containsExactly("Noroeste", "Nordeste", "Centro Ocidental", "Centro Oriental", "Metropolitana", "Sudeste", "Sudoeste");
        assertThat(((Number) JsonPath.read(pr, "$.wecom.metro")).doubleValue()).isEqualTo(164.18);
    }

    @Test
    void fluxoCompletoDoTecnico() throws Exception {
        MockHttpSession tec = novoTecnico();
        String id = criar(tec, LocalDate.now().toString(), "Canoas");
        // acionar exige o ticket principal
        assertThat(status(json(patch("/api/mudancas/" + id + "/situacao"), "{\"situacao\":\"acionada\"}"), tec)).isEqualTo(409);
        assertThat(status(json(put("/api/mudancas/" + id + "/ticket"), "{\"numero\":\"123456\"}"), tec)).isEqualTo(400);
        assertThat(status(json(put("/api/mudancas/" + id + "/ticket"), "{\"numero\":\"" + ticket() + "\"}"), tec)).isEqualTo(200);
        // agendada para hoje: acionar leva direto para Em atendimento, com o mesmo responsável
        String r = body(json(patch("/api/mudancas/" + id + "/situacao"), "{\"situacao\":\"acionada\"}"), tec);
        assertThat((String) JsonPath.read(r, "$.demanda.situacao")).isEqualTo("atendimento");
        assertThat((String) JsonPath.read(r, "$.demanda.acionadaEm")).isEqualTo(LocalDate.now().toString());
        assertThat((List<String>) JsonPath.read(r, "$.demanda.historico[*].texto")).anyMatch(t -> t.startsWith("Status alterado automaticamente: Acionada → Em atendimento"));
        // o técnico não cancela nem exclui
        assertThat(status(json(patch("/api/mudancas/" + id + "/situacao"), "{\"situacao\":\"cancelada\",\"motivo\":\"x\"}"), tec)).isEqualTo(403);
        assertThat(status(json(delete("/api/mudancas/" + id), "{\"motivo\":\"x\"}"), tec)).isEqualTo(403);
        assertThat(status(json(put("/api/precos"), "{}"), tec)).isEqualTo(403);
        assertThat(status(get("/api/lixeira"), tec)).isEqualTo(403);
        // o coordenador cancela, com motivo, e a demanda fica somente leitura
        assertThat(status(json(patch("/api/mudancas/" + id + "/situacao"), "{\"situacao\":\"cancelada\"}"), admin)).isEqualTo(400);
        assertThat(status(json(patch("/api/mudancas/" + id + "/situacao"), "{\"situacao\":\"cancelada\",\"motivo\":\"Pedido retirado\"}"), admin)).isEqualTo(200);
        assertThat(status(json(put("/api/mudancas/" + id + "/ticket"), "{\"numero\":\"" + ticket() + "\"}"), tec)).isEqualTo(409);
        assertThat(status(json(post("/api/mudancas/" + id + "/historico"), "{\"texto\":\"Anotação depois de encerrada\"}"), tec)).isEqualTo(200);
    }

    @Test
    void demandaAntigaComTicketsVaiParaValidacaoEConclui() throws Exception {
        MockHttpSession tec = novoTecnico();
        String id = criar(tec, LocalDate.now().minusDays(10).toString(), "Pelotas");
        body(json(put("/api/mudancas/" + id + "/ticket"), "{\"numero\":\"" + ticket() + "\"}"), tec);
        String r = body(json(post("/api/mudancas/" + id + "/subtickets"), "{\"empresa\":\"CDS\",\"numeros\":\"" + ticket() + "\",\"servico\":\"Mudança de Local\",\"quantidade\":2}"), tec);
        assertThat((String) JsonPath.read(r, "$.demanda.situacao")).isEqualTo("pendente");
        assertThat((String) JsonPath.read(r, "$.demanda.acionadaEm")).isEqualTo(LocalDate.now().minusDays(10).toString());
        // Para Validação remarcada para o futuro volta para Acionada; para hoje, Em atendimento
        r = body(json(put("/api/mudancas/" + id), dados(LocalDate.now().plusDays(3).toString(), "Pelotas")), tec);
        assertThat((String) JsonPath.read(r, "$.demanda.situacao")).isEqualTo("acionada");
        assertThat((List<String>) JsonPath.read(r, "$.demanda.historico[*].texto")).anyMatch(t -> t.equals("Agendamento remarcado. Status alterado: Para validação → Acionada."));
        r = body(json(put("/api/mudancas/" + id), dados(LocalDate.now().toString(), "Pelotas")), tec);
        assertThat((String) JsonPath.read(r, "$.demanda.situacao")).isEqualTo("atendimento");
        // e, com o período de novo no passado, volta sozinha para Para Validação
        r = body(json(put("/api/mudancas/" + id), dados(LocalDate.now().minusDays(2).toString(), "Pelotas")), tec);
        assertThat((String) JsonPath.read(r, "$.demanda.situacao")).isEqualTo("pendente");
        r = body(json(patch("/api/mudancas/" + id + "/situacao"), "{\"situacao\":\"concluida\"}"), tec);
        assertThat((String) JsonPath.read(r, "$.demanda.situacao")).isEqualTo("concluida");
        assertThat((Object) JsonPath.read(r, "$.demanda.responsavel")).isNull();
        // concluída não pode ser excluída
        assertThat(status(json(delete("/api/mudancas/" + id), "{\"motivo\":\"teste\"}"), admin)).isEqualTo(409);
    }

    @Test
    void custoDoRelatorio() throws Exception {
        MockHttpSession tec = novoTecnico();
        String id = criar(tec, LocalDate.now().plusDays(5).toString(), "Canoas");
        String infraSemMetro = ticket();
        // CDS em Canoas (Metropolitana): 2 × R$ 160,00
        body(json(post("/api/mudancas/" + id + "/subtickets"), "{\"empresa\":\"CDS\",\"numeros\":\"" + ticket() + "\",\"servico\":\"Mudança de Local\",\"quantidade\":2}"), tec);
        // Infraestrutura sem metro linear: uma verba de 15 m (R$ 2.462,70), qualquer que seja a quantidade
        body(json(post("/api/mudancas/" + id + "/subtickets"), "{\"empresa\":\"WECOM\",\"numeros\":\"" + infraSemMetro + "\",\"servico\":\"Infraestrutura\",\"quantidade\":3}"), tec);
        // Infraestrutura com metro linear: 2 × R$ 164,18, mesmo com quantidade 1
        body(json(post("/api/mudancas/" + id + "/subtickets"), "{\"empresa\":\"WECOM\",\"numeros\":\"" + ticket() + "\",\"servico\":\"Infraestrutura\",\"quantidade\":1,\"metro\":2}"), tec);
        // Realocação: 1 × R$ 4.121,86
        body(json(post("/api/mudancas/" + id + "/subtickets"), "{\"empresa\":\"WECOM\",\"numeros\":\"" + ticket() + "\",\"servico\":\"Realocação\",\"quantidade\":1}"), tec);
        String c = body(get("/api/mudancas/" + id + "/custo"), tec);
        assertThat(((Number) JsonPath.read(c, "$.infra")).longValue()).isEqualTo(246270 + 32836);
        // a parte da WECOM: Infraestrutura e Realocação (sem a CDS)
        assertThat(((Number) JsonPath.read(c, "$.wecom")).longValue()).isEqualTo(246270 + 32836 + 412186);
        assertThat(((Number) JsonPath.read(c, "$.total")).longValue()).isEqualTo(32000 + 246270 + 32836 + 412186);
        assertThat((List<String>) JsonPath.read(c, "$.verbas[*].numero")).containsExactly(infraSemMetro);
        // o coordenador muda um valor e o custo acompanha
        String pr = body(get("/api/precos"), admin).replace("164.18", "200.00");
        assertThat(status(json(put("/api/precos"), pr), admin)).isEqualTo(200);
        c = body(get("/api/mudancas/" + id + "/custo"), tec);
        assertThat(((Number) JsonPath.read(c, "$.infra")).longValue()).isEqualTo(300000 + 40000);
        body(json(put("/api/precos"), pr.replace("200.0", "164.18").replace("200.00", "164.18")), admin);
    }

    @Test
    void subticketEUnicoEntreDemandas() throws Exception {
        MockHttpSession tec = novoTecnico();
        String a = criar(tec, LocalDate.now().plusDays(4).toString(), "Canoas");
        String b = criar(tec, LocalDate.now().plusDays(4).toString(), "Canoas");
        String n = ticket();
        body(json(post("/api/mudancas/" + a + "/subtickets"), "{\"empresa\":\"CDS\",\"numeros\":\"" + n + "\",\"servico\":\"Instalação\",\"quantidade\":1}"), tec);
        // repetido em outra demanda: recusa e não inclui nenhum dos números enviados juntos
        MvcResult r = mvc.perform(json(post("/api/mudancas/" + b + "/subtickets"), "{\"empresa\":\"CDS\",\"numeros\":\"" + ticket() + " / " + n + "\",\"servico\":\"Instalação\",\"quantidade\":1}").session(tec)).andReturn();
        assertThat(r.getResponse().getStatus()).isEqualTo(409);
        assertThat(r.getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8)).contains(n);
        assertThat((List<?>) JsonPath.read(body(get("/api/mudancas/" + b), tec), "$.subtickets")).isEmpty();
        // 7 dígitos
        assertThat(status(json(post("/api/mudancas/" + b + "/subtickets"), "{\"empresa\":\"CDS\",\"numeros\":\"123456\",\"servico\":\"Instalação\",\"quantidade\":1}"), tec)).isEqualTo(400);
    }

    @Test
    void localPrecisaSerDaLista() throws Exception {
        MockHttpSession tec = novoTecnico();
        String eu = meuId(tec);
        int st = status(json(post("/api/mudancas"), "{\"sei\":\"\",\"comarca\":\"Foro Centl\",\"descricao\":\"Teste\",\"responsavel\":\"" + eu + "\"}"), tec);
        assertThat(st).isEqualTo(400);
        // "Foro da Comarca de Canoas" é o mesmo local do catálogo
        String r = body(json(post("/api/mudancas"), "{\"sei\":\"\",\"comarca\":\"Foro da Comarca de Canoas\",\"descricao\":\"Teste\",\"responsavel\":\"" + eu + "\"}"), tec);
        assertThat((String) JsonPath.read(r, "$.demanda.comarca")).isEqualTo("Canoas");
    }

    @Test
    void novaDemandaExigeTecnicoResponsavel() throws Exception {
        MockHttpSession tec = novoTecnico();
        String corpo = "{\"sei\":\"\",\"comarca\":\"Canoas\",\"descricao\":\"Teste\",\"responsavel\":\"%s\"}";
        assertThat(status(json(post("/api/mudancas"), corpo.formatted("")), tec)).isEqualTo(400);
        assertThat(status(json(post("/api/mudancas"), corpo.formatted("coordenador")), admin)).isEqualTo(400);
        String r = body(json(post("/api/mudancas"), corpo.formatted(meuId(tec))), admin);
        assertThat((String) JsonPath.read(r, "$.demanda.responsavel")).isEqualTo(meuId(tec));
    }

    @Test
    void acionamentoPodeSerDesfeito() throws Exception {
        MockHttpSession tec = novoTecnico();
        String id = criar(tec, LocalDate.now().plusDays(3).toString(), "Canoas");
        // Pendente não volta para Pendente
        assertThat(status(json(patch("/api/mudancas/" + id + "/situacao"), "{\"situacao\":\"nova\"}"), tec)).isEqualTo(409);
        String tk = ticket();
        body(json(put("/api/mudancas/" + id + "/ticket"), "{\"numero\":\"" + tk + "\"}"), tec);
        body(json(patch("/api/mudancas/" + id + "/situacao"), "{\"situacao\":\"acionada\"}"), tec);
        String r = body(json(patch("/api/mudancas/" + id + "/situacao"), "{\"situacao\":\"nova\"}"), tec);
        assertThat((String) JsonPath.read(r, "$.demanda.situacao")).isEqualTo("nova");
        assertThat((Object) JsonPath.read(r, "$.demanda.acionadaEm")).isNull();
        assertThat((String) JsonPath.read(r, "$.demanda.ticketPrincipal")).isEqualTo(tk);
        assertThat((String) JsonPath.read(r, "$.demanda.responsavel")).isEqualTo(meuId(tec));
        assertThat((List<String>) JsonPath.read(r, "$.demanda.historico[*].texto")).contains("Acionamento desfeito. Status alterado: Acionada → Pendente.");
        // e pode ser acionada de novo
        r = body(json(patch("/api/mudancas/" + id + "/situacao"), "{\"situacao\":\"acionada\"}"), tec);
        assertThat((String) JsonPath.read(r, "$.demanda.situacao")).isEqualTo("acionada");
    }

    @Test
    void acionarComAgendamentoNaJanela() throws Exception {
        MockHttpSession tec = novoTecnico();
        String id = criar(tec, "", "Canoas");
        body(json(put("/api/mudancas/" + id + "/ticket"), "{\"numero\":\"" + ticket() + "\"}"), tec);
        String ini = LocalDate.now().plusDays(5).toString(); String fim = LocalDate.now().plusDays(6).toString();
        // datas inválidas não acionam
        assertThat(status(json(patch("/api/mudancas/" + id + "/situacao"), "{\"situacao\":\"acionada\",\"inicio\":\"" + fim + "\",\"fim\":\"" + ini + "\"}"), tec)).isEqualTo(400);
        assertThat(status(json(patch("/api/mudancas/" + id + "/situacao"), "{\"situacao\":\"acionada\",\"inicio\":\"" + ini + "\",\"hora\":\"25:00\"}"), tec)).isEqualTo(400);
        String r = body(json(patch("/api/mudancas/" + id + "/situacao"), "{\"situacao\":\"acionada\",\"inicio\":\"" + ini + "\",\"fim\":\"" + fim + "\",\"hora\":\"13:00\"}"), tec);
        assertThat((String) JsonPath.read(r, "$.demanda.situacao")).isEqualTo("acionada");
        assertThat((String) JsonPath.read(r, "$.demanda.inicio")).isEqualTo(ini);
        assertThat((String) JsonPath.read(r, "$.demanda.fim")).isEqualTo(fim);
        assertThat((String) JsonPath.read(r, "$.demanda.hora")).isEqualTo("13:00");
        assertThat((List<String>) JsonPath.read(r, "$.demanda.historico[*].texto")).anyMatch(t -> t.startsWith("Agendamento alterado para "));
    }

    @Test
    void numeroDoSubticketPodeSerCorrigido() throws Exception {
        MockHttpSession tec = novoTecnico();
        String id = criar(tec, LocalDate.now().plusDays(3).toString(), "Canoas");
        String a = ticket(), b = ticket(), novo = ticket();
        body(json(post("/api/mudancas/" + id + "/subtickets"), "{\"empresa\":\"CDS\",\"numeros\":\"" + a + " / " + b + "\",\"servico\":\"Mudança de Local\",\"quantidade\":1}"), tec);
        String outra = criar(tec, LocalDate.now().plusDays(3).toString(), "Pelotas"); String c = ticket();
        body(json(post("/api/mudancas/" + outra + "/subtickets"), "{\"empresa\":\"CDS\",\"numeros\":\"" + c + "\",\"servico\":\"Mudança de Local\",\"quantidade\":1}"), tec);
        String url = "/api/mudancas/" + id + "/subtickets/" + a;
        // 7 dígitos, não repete na mesma demanda nem em outra
        assertThat(status(json(patch(url), "{\"campo\":\"numero\",\"valor\":\"123456\"}"), tec)).isEqualTo(400);
        assertThat(status(json(patch(url), "{\"campo\":\"numero\",\"valor\":\"" + b + "\"}"), tec)).isEqualTo(409);
        assertThat(status(json(patch(url), "{\"campo\":\"numero\",\"valor\":\"" + c + "\"}"), tec)).isEqualTo(409);
        String r = body(json(patch(url), "{\"campo\":\"numero\",\"valor\":\"" + novo + "\"}"), tec);
        assertThat((List<String>) JsonPath.read(r, "$.demanda.subtickets[*].numero")).contains(novo, b).doesNotContain(a);
        assertThat((List<String>) JsonPath.read(r, "$.demanda.historico[*].texto")).anyMatch(t -> t.endsWith("número alterado para " + novo + "."));
    }

    @Test
    void ticketPrincipalPodeSerRemovido() throws Exception {
        MockHttpSession tec = novoTecnico();
        String id = criar(tec, LocalDate.now().plusDays(3).toString(), "Canoas");
        String tk = ticket();
        body(json(put("/api/mudancas/" + id + "/ticket"), "{\"numero\":\"" + tk + "\"}"), tec);
        // em Pendente, só sai o ticket
        String r = body(delete("/api/mudancas/" + id + "/ticket").with(csrf()), tec);
        assertThat((Object) JsonPath.read(r, "$.demanda.ticketPrincipal")).isNull();
        assertThat((String) JsonPath.read(r, "$.demanda.situacao")).isEqualTo("nova");
        assertThat((List<String>) JsonPath.read(r, "$.demanda.historico[*].texto")).contains("Ticket principal " + tk + " removido.");
        // em Acionada, a demanda volta para Pendente
        body(json(put("/api/mudancas/" + id + "/ticket"), "{\"numero\":\"" + tk + "\"}"), tec);
        body(json(patch("/api/mudancas/" + id + "/situacao"), "{\"situacao\":\"acionada\"}"), tec);
        r = body(delete("/api/mudancas/" + id + "/ticket").with(csrf()), tec);
        assertThat((String) JsonPath.read(r, "$.demanda.situacao")).isEqualTo("nova");
        assertThat((Object) JsonPath.read(r, "$.demanda.acionadaEm")).isNull();
        // Em Atendimento: não sai (só troca o número)
        String hoje = criar(tec, LocalDate.now().toString(), "Canoas");
        body(json(put("/api/mudancas/" + hoje + "/ticket"), "{\"numero\":\"" + ticket() + "\"}"), tec);
        body(json(patch("/api/mudancas/" + hoje + "/situacao"), "{\"situacao\":\"acionada\"}"), tec);
        assertThat(status(delete("/api/mudancas/" + hoje + "/ticket").with(csrf()), tec)).isEqualTo(409);
        // sem login, nada
        assertThat(mvc.perform(delete("/api/mudancas/" + id + "/ticket").with(csrf())).andReturn().getResponse().getStatus()).isEqualTo(401);
    }

    @Test
    void descricaoDoSubticketEInformacoesCom250() throws Exception {
        MockHttpSession tec = novoTecnico();
        String id = criar(tec, LocalDate.now().plusDays(3).toString(), "Canoas");
        String n = ticket();
        body(json(post("/api/mudancas/" + id + "/subtickets"), "{\"empresa\":\"CDS\",\"numeros\":\"" + n + "\",\"servico\":\"Instalação\",\"quantidade\":1}"), tec);
        String url = "/api/mudancas/" + id + "/subtickets/" + n;
        String r = body(json(patch(url), "{\"campo\":\"descricao\",\"valor\":\"Sala 1001, 2º andar\"}"), tec);
        assertThat((String) JsonPath.read(r, "$.demanda.subtickets[0].descricao")).isEqualTo("Sala 1001, 2º andar");
        assertThat((List<String>) JsonPath.read(r, "$.demanda.historico[*].texto")).anyMatch(t -> t.endsWith("descrição incluída.")).noneMatch(t -> t.contains("Sala 1001"));
        assertThat(status(json(patch(url), "{\"campo\":\"descricao\",\"valor\":\"" + "x".repeat(1001) + "\"}"), tec)).isEqualTo(400);
        // até 1000 caracteres; o histórico só diz que a descrição mudou
        r = body(json(patch(url), "{\"campo\":\"descricao\",\"valor\":\"" + "y".repeat(1000) + "\"}"), tec);
        assertThat((String) JsonPath.read(r, "$.demanda.subtickets[0].descricao")).hasSize(1000);
        assertThat((List<String>) JsonPath.read(r, "$.demanda.historico[*].texto")).anyMatch(t -> t.endsWith("descrição alterada."));
        r = body(json(patch(url), "{\"campo\":\"descricao\",\"valor\":\"\"}"), tec);
        assertThat((String) JsonPath.read(r, "$.demanda.subtickets[0].descricao")).isEmpty();
        // Informações adicionais: até 250 caracteres
        String dados = "{\"sei\":\"\",\"comarca\":\"Canoas\",\"descricao\":\"Teste\",\"responsavel\":\"" + meuId(tec) + "\",\"inicio\":\""
                + LocalDate.now().plusDays(3) + "\",\"informacoes\":\"%s\"}";
        assertThat(status(json(put("/api/mudancas/" + id), dados.formatted("i".repeat(250))), tec)).isEqualTo(200);
        assertThat(status(json(put("/api/mudancas/" + id), dados.formatted("i".repeat(251))), tec)).isEqualTo(400);
    }

    @Test
    void descricaoDoSubticketJaNaInclusao() throws Exception {
        MockHttpSession tec = novoTecnico();
        String id = criar(tec, LocalDate.now().plusDays(3).toString(), "Canoas");
        String n = ticket();
        String inclusao = "{\"empresa\":\"CDS\",\"numeros\":\"%s\",\"servico\":\"Instalação\",\"quantidade\":1,\"descricao\":\"%s\"}";
        // acima de 1000 caracteres nada é incluído
        assertThat(status(json(post("/api/mudancas/" + id + "/subtickets"), inclusao.formatted(n, "x".repeat(1001))), tec)).isEqualTo(400);
        String r = body(json(post("/api/mudancas/" + id + "/subtickets"), inclusao.formatted(n, "  Sala 1001, 2º andar ")), tec);
        assertThat((String) JsonPath.read(r, "$.demanda.subtickets[0].descricao")).isEqualTo("Sala 1001, 2º andar");
        // o histórico registra só que veio com descrição, não o texto
        assertThat((List<String>) JsonPath.read(r, "$.demanda.historico[*].texto")).anyMatch(t -> t.endsWith(", com descrição.")).noneMatch(t -> t.contains("Sala 1001"));
    }

    @Test
    void complexidadePadraoNormalEAlteravel() throws Exception {
        MockHttpSession tec = novoTecnico();
        String eu = meuId(tec);
        String corpo = "{\"sei\":\"\",\"comarca\":\"Canoas\",\"descricao\":\"Teste\",\"responsavel\":\"" + eu + "\"%s}";
        // sem escolher: Normal
        String r = body(json(post("/api/mudancas"), corpo.formatted("")), tec);
        assertThat((String) JsonPath.read(r, "$.demanda.complexidade")).isEqualTo("normal");
        assertThat(status(json(post("/api/mudancas"), corpo.formatted(",\"complexidade\":\"altissima\"")), tec)).isEqualTo(400);
        r = body(json(post("/api/mudancas"), corpo.formatted(",\"complexidade\":\"alta\"")), tec);
        assertThat((String) JsonPath.read(r, "$.demanda.complexidade")).isEqualTo("alta");
        String id = String.valueOf((Integer) JsonPath.read(r, "$.demanda.id"));
        // salvar sem o campo (tela antiga) não mexe; com o campo, troca e vai ao histórico
        r = body(json(put("/api/mudancas/" + id), corpo.formatted("")), tec);
        assertThat((String) JsonPath.read(r, "$.demanda.complexidade")).isEqualTo("alta");
        r = body(json(put("/api/mudancas/" + id), corpo.formatted(",\"complexidade\":\"baixa\"")), tec);
        assertThat((String) JsonPath.read(r, "$.demanda.complexidade")).isEqualTo("baixa");
        assertThat((List<String>) JsonPath.read(r, "$.demanda.historico[*].texto")).contains("Complexidade alterada: Alta → Baixa.");
    }

    @Test
    void lixeiraERestauracao() throws Exception {
        MockHttpSession tec = novoTecnico();
        String id = criar(tec, LocalDate.now().plusDays(3).toString(), "Torres");
        assertThat(status(json(delete("/api/mudancas/" + id), "{\"motivo\":\"\"}"), admin)).isEqualTo(400);
        assertThat(status(json(delete("/api/mudancas/" + id), "{\"motivo\":\"Duplicada\"}"), admin)).isEqualTo(204);
        assertThat(status(get("/api/mudancas/" + id), tec)).isEqualTo(404);
        assertThat((List<Integer>) JsonPath.read(body(get("/api/lixeira"), admin), "$[*].id")).contains(Integer.valueOf(id));
        String r = body(post("/api/lixeira/" + id + "/restaurar").with(csrf()), admin);
        assertThat((String) JsonPath.read(r, "$.situacao")).isEqualTo("nova");
        assertThat(status(get("/api/mudancas/" + id), tec)).isEqualTo(200);
    }

    @Test
    void excluirTecnicoComDemandasExigeTransferir() throws Exception {
        String login = "tec" + SEQ.incrementAndGet();
        String conta = body(json(post("/api/equipe"), "{\"nome\":\"Pessoa " + login + "\",\"login\":\"" + login + "\",\"cor\":\"#3E7C8A\"}"), admin);
        String pid = JsonPath.read(conta, "$.pessoa.id");
        MockHttpSession tec = entrarPrimeiraVez(login, JsonPath.read(conta, "$.senha"));
        String id = criar(tec, LocalDate.now().plusDays(3).toString(), "Canoas", pid);
        assertThat(status(post("/api/equipe/" + pid + "/excluir").with(csrf()), admin)).isEqualTo(409);
        String t = body(json(post("/api/equipe/" + pid + "/transferir"), "{\"para\":\"\",\"demandas\":[],\"desativar\":true}"), admin);
        assertThat((Integer) JsonPath.read(t, "$.paraCoordenador")).isEqualTo(1);
        // criou a demanda e aparece no histórico: a conta fica (desativada) para o nome continuar no histórico
        assertThat((Boolean) JsonPath.read(t, "$.apagada")).isFalse();
        assertThat((List<String>) JsonPath.read(body(get("/api/pessoas"), admin), "$[*].id")).contains(pid);
        assertThat((String) JsonPath.read(body(get("/api/mudancas/" + id), admin), "$.responsavel")).isEqualTo("coordenador");
        // excluído: a sessão dele cai
        assertThat(status(get("/api/mudancas"), tec)).isEqualTo(401);
    }

    @Test
    void contaSemRegistrosEApagadaDeVez() throws Exception {
        String login = "tec" + SEQ.incrementAndGet();
        String conta = body(json(post("/api/equipe"), "{\"nome\":\"Pessoa " + login + "\",\"login\":\"" + login + "\"}"), admin);
        String pid = JsonPath.read(conta, "$.pessoa.id");
        String r = body(post("/api/equipe/" + pid + "/excluir").with(csrf()), admin);
        assertThat((Boolean) JsonPath.read(r, "$.apagada")).isTrue();
        assertThat((List<String>) JsonPath.read(body(get("/api/pessoas"), admin), "$[*].id")).doesNotContain(pid);
        // o usuário fica livre para uma conta nova
        assertThat(status(json(post("/api/equipe"), "{\"nome\":\"Pessoa " + login + "\",\"login\":\"" + login + "\"}"), admin)).isEqualTo(201);
    }

    @Test
    void nomeAte30EUsuarioAte20Caracteres() throws Exception {
        String nome = "{\"nome\":\"%s\",\"login\":\"%s\"}";
        assertThat(status(json(post("/api/equipe"), nome.formatted("N".repeat(31), "tec" + SEQ.incrementAndGet())), admin)).isEqualTo(400);
        assertThat(status(json(post("/api/equipe"), nome.formatted("Pessoa " + SEQ.incrementAndGet(), "u".repeat(21))), admin)).isEqualTo(400);
        String login = "u".repeat(16) + (1000 + SEQ.incrementAndGet() % 9000);
        String conta = body(json(post("/api/equipe"), nome.formatted("N".repeat(24) + (100000 + SEQ.get()), login)), admin);
        assertThat((String) JsonPath.read(conta, "$.pessoa.login")).hasSize(20);
    }

    @Test
    void administradorEUmSo() throws Exception {
        // pedir perfil de coordenador não adianta: toda conta nova é de técnico
        String login = "tec" + SEQ.incrementAndGet();
        String conta = body(json(post("/api/equipe"), "{\"nome\":\"Pessoa " + login + "\",\"login\":\"" + login + "\",\"perfil\":\"COORDENADOR\"}"), admin);
        assertThat((String) JsonPath.read(conta, "$.pessoa.perfil")).isEqualTo("TECNICO");
        // o administrador não pode ser excluído
        String adminId = JsonPath.read(body(get("/api/sessao"), admin), "$.id");
        assertThat(status(post("/api/equipe/" + adminId + "/excluir").with(csrf()), admin)).isEqualTo(409);
        // e o técnico não exclui ninguém
        MockHttpSession tec = entrarPrimeiraVez(login, JsonPath.read(conta, "$.senha"));
        assertThat(status(post("/api/equipe/" + adminId + "/excluir").with(csrf()), tec)).isEqualTo(403);
    }

    @Test
    void redefinirSenhaDerrubaASessao() throws Exception {
        String login = "tec" + SEQ.incrementAndGet();
        String conta = body(json(post("/api/equipe"), "{\"nome\":\"Pessoa " + login + "\",\"login\":\"" + login + "\"}"), admin);
        MockHttpSession tec = entrarPrimeiraVez(login, JsonPath.read(conta, "$.senha"));
        assertThat(status(get("/api/mudancas"), tec)).isEqualTo(200);
        body(post("/api/equipe/" + JsonPath.read(conta, "$.pessoa.id") + "/redefinir-senha").with(csrf()), admin);
        assertThat(status(get("/api/mudancas"), tec)).isEqualTo(401);
    }

    @Test
    void bloqueiaDepoisDeCincoTentativasErradas() throws Exception {
        String login = "tec" + SEQ.incrementAndGet();
        String conta = body(json(post("/api/equipe"), "{\"nome\":\"Pessoa " + login + "\",\"login\":\"" + login + "\"}"), admin);
        for (int i = 0; i < 5; i++) {
            assertThat(mvc.perform(json(post("/api/login"), "{\"usuario\":\"" + login + "\",\"senha\":\"errada\"}")).andReturn().getResponse().getStatus()).isEqualTo(401);
        }
        MvcResult r = mvc.perform(json(post("/api/login"), "{\"usuario\":\"" + login + "\",\"senha\":\"" + JsonPath.read(conta, "$.senha") + "\"}")).andReturn();
        assertThat(r.getResponse().getStatus()).isEqualTo(429);
    }

    @Test
    void solicitacaoDeAcessoAprovadaCriaAConta() throws Exception {
        String login = "pedido" + SEQ.incrementAndGet();
        assertThat(mvc.perform(json(post("/api/acesso/solicitar"), "{\"nome\":\"Nome " + login + "\",\"login\":\"" + login + "\"}")).andReturn().getResponse().getStatus()).isEqualTo(204);
        String ls = body(get("/api/acesso/solicitacoes"), admin);
        Integer sid = ((List<Integer>) JsonPath.read(ls, "$[?(@.login=='" + login + "')].id")).get(0);
        String conta = body(json(post("/api/acesso/solicitacoes/" + sid + "/aprovar"), "{\"cor\":\"#8A6B3D\"}"), admin);
        assertThat((String) JsonPath.read(conta, "$.pessoa.login")).isEqualTo(login);
        assertThat(entrarPrimeiraVez(login, JsonPath.read(conta, "$.senha"))).isNotNull();
    }

    @Test
    void bolinhaAzulSoSomeQuandoODestinatarioAbre() throws Exception {
        MockHttpSession ana = novoTecnico();
        MockHttpSession bruno = novoTecnico();
        String id = criar(bruno, LocalDate.now().plusDays(3).toString(), "Canoas", meuId(ana));
        assertThat((Object) JsonPath.read(body(get("/api/mudancas/" + id), ana), "$.aviso.para")).hasToString(meuId(ana));
        // um colega e o administrador abrem o card: o aviso da Ana continua
        assertThat(status(post("/api/mudancas/" + id + "/visto").with(csrf()), bruno)).isEqualTo(204);
        assertThat(status(post("/api/mudancas/" + id + "/visto").with(csrf()), admin)).isEqualTo(204);
        assertThat((Object) JsonPath.read(body(get("/api/mudancas/" + id), ana), "$.aviso")).isNotNull();
        // a Ana abre: o aviso some
        assertThat(status(post("/api/mudancas/" + id + "/visto").with(csrf()), ana)).isEqualTo(204);
        assertThat((Object) JsonPath.read(body(get("/api/mudancas/" + id), ana), "$.aviso")).isNull();
    }

    // ------------------------------------------------------------------ apoio

    private MockHttpSession novoTecnico() throws Exception {
        String login = "tec" + SEQ.incrementAndGet();
        String conta = body(json(post("/api/equipe"), "{\"nome\":\"Pessoa " + login + "\",\"login\":\"" + login + "\"}"), admin);
        return entrarPrimeiraVez(login, JsonPath.read(conta, "$.senha"));
    }

    private MockHttpSession entrarPrimeiraVez(String login, String temporaria) throws Exception {
        MvcResult r = mvc.perform(json(post("/api/login"), "{\"usuario\":\"" + login + "\",\"senha\":\"" + temporaria + "\"}")).andReturn();
        assertThat(r.getResponse().getStatus()).isEqualTo(200);
        MockHttpSession s = (MockHttpSession) r.getRequest().getSession();
        assertThat(status(json(post("/api/conta/senha"), "{\"atual\":\"" + temporaria + "\",\"nova\":\"senha-pessoal-1\"}"), s)).isEqualTo(200);
        return s;
    }

    /** Cria a demanda com o próprio técnico logado como responsável. */
    private String criar(MockHttpSession s, String inicio, String local) throws Exception {
        return criar(s, inicio, local, meuId(s));
    }

    private String meuId(MockHttpSession s) throws Exception {
        return JsonPath.read(body(get("/api/sessao"), s), "$.id");
    }

    private String criar(MockHttpSession s, String inicio, String local, String responsavel) throws Exception {
        String r = body(json(post("/api/mudancas"), "{\"sei\":\"8.2026.9745/000001-1\",\"comarca\":\"" + local + "\",\"descricao\":\"Teste\",\"responsavel\":\"" + responsavel + "\",\"inicio\":\"" + inicio + "\"}"), s);
        return String.valueOf((Integer) JsonPath.read(r, "$.demanda.id"));
    }

    private static String dados(String inicio, String local) {
        return "{\"sei\":\"8.2026.9745/000001-1\",\"comarca\":\"" + local + "\",\"descricao\":\"Teste\",\"responsavel\":\"coordenador\",\"inicio\":\"" + inicio + "\"}";
    }

    private static String ticket() { return String.valueOf(5000000 + SEQ.incrementAndGet()); }

    private static MockHttpServletRequestBuilder json(MockHttpServletRequestBuilder b, String corpo) {
        return b.contentType(MediaType.APPLICATION_JSON).content(corpo).with(csrf());
    }

    private int status(MockHttpServletRequestBuilder b, MockHttpSession s) throws Exception {
        return mvc.perform(b.session(s)).andReturn().getResponse().getStatus();
    }

    private String body(MockHttpServletRequestBuilder b, MockHttpSession s) throws Exception {
        MvcResult r = mvc.perform(b.session(s)).andReturn();
        assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isBetween(200, 299);
        return r.getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
    }
}
