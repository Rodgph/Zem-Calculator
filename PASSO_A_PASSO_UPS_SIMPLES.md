# Passo a Passo: Criar Anúncio Simples no UpSeller

> **Pré-requisito**: Produto já cadastrado no sistema com custo, preço Shopee e imagem.

---

## 1. No Sistema (Zem Calculator)

### 1.1 Acesse o contêiner
```
Menu lateral → Produtos → Selecione o contêiner
```

### 1.2 Localize o produto
- Use **busca** (nome/SKU) ou **filtros** (prefixo SKU, ordenação)
- Produto deve ter:
  - ✅ **Nome** preenchido
  - ✅ **SKU** único
  - ✅ **Custo** > 0
  - ✅ **Preço Shopee** (calculado pela margem ou digitado)
  - ✅ **Imagem principal** (upload feito)

### 1.3 Clique no botão 🤖 (Criar anúncio com IA)
```
Coluna "Ações" → Botão com ícone de robô 🤖
```

### 1.4 Popover: Escolha e recorte das fotos
```
┌─────────────────────────────────────┐
│ Escolha as fotos do produto         │
│ [×]                                  │
├─────────────────────────────────────┤
│ Marque a foto e arraste uma caixa   │
│ dentro dela para recortar somente   │
│ o produto. O que ficar fora da caixa│
│ não será enviado como referência.   │
├─────────────────────────────────────┤
│ ☑ Imagem principal    [recorte]     │
│ ☐ Imagem secundária   [recorte]     │
├─────────────────────────────────────┤
│ [Cancelar]        [Confirmar seleção]│
└─────────────────────────────────────┘
```

**Ações**:
1. **Marque** ☑ a(s) imagem(ns) desejada(s)
2. **Arraste** o retângulo verde sobre o produto na imagem
   - Ajuste cantos para cobrir **apenas o produto**
   - O que ficar fora **não vai para a IA**
3. Clique **[Confirmar seleção]**

> ⚠️ **Obrigatório**: Pelo menos 1 imagem com recorte válido.

---

## 2. Nova Aba: UpSeller Abre Automaticamente

URL aberta: `https://app.upseller.com/pt/products/shopee/create#zem-listing={...}`

### 2.1 Permita pop-ups (se bloqueado)
```
🔒 Ícone na barra de endereço → "Permitir pop-ups para este site" → Fechar → Clique 🤖 novamente
```

---

## 3. No UpSeller - Tela "Criar Anúncio Shopee"

### 3.1 Aba "Dados Básicos" (já pré-preenchida)

| Campo | Valor | Ação |
|-------|-------|------|
| **Título do anúncio** | Gerado pela IA (baseado no nome + categoria) | **Revise e edite** se necessário |
| **Categoria** | Pré-selecionada (ex: Moda > Calçados > Tênis) | **Confirme** ou altere |
| **Marca** | — | Selecione ou "Sem marca" |
| **Modelo** | — | Opcional |

> 💡 A IA já sugeriu título otimizado para SEO Shopee. **Não apague** — apenas ajuste.

### 3.2 Aba "Variações" → **DEVE ESTAR "Sem variação"**

```
Tipo de anúncio: ○ Sem variação  ● Com variação
                                      ↑
                              Deixe em "Sem variação"
```

> ⚠️ **Importante**: Para anúncio simples, **não ative** "Com variação". O sistema já detecta se há variações e abre o tipo correto.

### 3.3 Aba "Preço e Estoque"

| Campo | Valor Pré-preenchido | Ação |
|-------|---------------------|------|
| **Preço original** | `listingPrice` (ex: 299,90) | **Confirme** |
| **Preço promocional** | `promotionPrice` (ex: 269,90) | **Confirme** ou ajuste |
| **Estoque** | 0 | **Digite a quantidade** |
| **Código do vendedor (SKU)** | SKU do produto (ex: ABC123) | **Confirme** |

> 💰 **Preço original** = preço de venda calculado com sua margem alvo
> 💰 **Preço promocional** = preço com desconto automático (regra UpSeller)

### 3.4 Aba "Descrição"

```
┌─────────────────────────────────────┐
│ Descrição do anúncio                │
│ [Gerar com IA]                      │
├─────────────────────────────────────┤
│ (Texto gerado pela IA aparece aqui) │
│ • Características                   │
│ • Especificações                    │
│ • Itens inclusos                    │
│ • Garantia                          │
└─────────────────────────────────────┘
```

**Ações**:
1. Clique **[Gerar com IA]** (botão roxo/azul)
2. **Revise** o texto gerado
3. **Edite** se quiser adicionar/remover info

### 3.5 Aba "Imagens"

```
┌─────────────────────────────────────┐
│ Imagens do anúncio (mín. 1, máx. 9) │
├─────────────────────────────────────┤
│ [Imagem 1] ← Seu recorte principal  │
│ [Imagem 2] ← Seu recorte secundário │
│ [+] Adicionar mais imagens          │
└─────────────────────────────────────┘
```

**O que vem do sistema**:
- ✅ **Imagem 1** = Recorte da imagem principal (já upado)
- ✅ **Imagem 2** = Recorte da imagem secundária (se marcou)

**O que a IA faz**:
- Clica **[Gerar 9 imagens com IA]** → Cria variações (fundo branco, lifestyle, detalhes, etc.)

**Ações recomendadas**:
1. **Confira** se as 2 primeiras são seus recortes
2. Clique **[Gerar 9 imagens com IA]**
3. **Delete** as que não gostar (mínimo 3 recomendado)
4. **Reordene** arrastando (1ª = capa do anúncio)

### 3.6 Aba "Logística" (opcional mas recomendado)

| Campo | Sugestão |
|-------|----------|
| **Peso (g)** | Peso real do produto + embalagem |
| **Comprimento (cm)** | Medida da caixa |
| **Largura (cm)** | Medida da caixa |
| **Altura (cm)** | Medida da caixa |
| **Frete grátis** | ✅ Se quiser oferecer |

### 3.7 Aba "Outras Informações"

| Campo | Ação |
|-------|------|
| **Garantia** | "30 dias" ou "Sem garantia" |
| **Certificação** | Deixe vazio se não tiver |
| **Conteúdo da embalagem** | Ex: "1 par de tênis, 1 caixa, 1 nota fiscal" |
| **Palavras-chave** | IA já preenche — revise |

---

## 4. Finalização

### 4.1 Botão "Salvar e Publicar"
```
┌─────────────────────────────────────┐
│                    [Salvar rascunho] │
│                    [Publicar anúncio]│
└─────────────────────────────────────┘
```

**Fluxo recomendado**:
1. **[Salvar rascunho]** → Revisa tudo com calma
2. Aba "Visualizar" → Confere como fica no app Shopee
3. **[Publicar anúncio]** → Vai para moderação Shopee

### 4.2 Após Publicar
- Status: **"Em moderação"** (ícone de relógio ⏳)
- Tempo: **Minutes a horas** (geralmente < 30 min)
- Notificação: Chega no UpSeller e e-mail quando aprovado

---

## 5. Checklist Rápido (Antes de Publicar)

```
☐ Título otimizado (palavras-chave principais no início)
☐ Categoria correta (não "Outros")
☐ Preço original = sua margem alvo
☐ Preço promocional atrativo (mín. 10% off)
☐ Estoque real informado
☐ SKU confere com seu sistema
☐ Descrição completa + formatação
☐ Mínimo 3 imagens boas (1ª = capa)
☐ Dimensões/peso reais (evita problema logística)
☐ Garantia e conteúdo da embalagem preenchidos
```

---

## 6. Pós-Publicação: Marcar no Sistema

Volte ao **Zem Calculator**:

1. Produto aparece com **checkbox "Anúncio criado"**
2. Marque ✅ → Fica verde + contador de conclusão sobe
3. Isso **não sincroniza automaticamente** — é controle seu

```
Coluna "Anúncio" → ☐ Anúncio criado  → Clique para marcar ✅
```

---

## 7. Problemas Comuns e Soluções

| Problema | Causa | Solução |
|----------|-------|---------|
| "Categoria não encontrada" | IA não achou categoria confiável | Selecione manualmente no UpSeller |
| "Preço fora do limite" | `listingPrice` > 999.999,99 | Reduza margem ou custo no sistema |
| "Imagem inválida" | Recorte muito pequeno/grande | Refazer recorte (mín. 400x400px) |
| "SKU duplicado" | Já existe anúncio com esse SKU | Use SKU diferente ou edite o existente |
| Popup não abre | Bloqueador do navegador | Permita pop-ups para app.upseller.com |

---

## 8. Atalhos Úteis no UpSeller

| Ação | Atalho |
|------|--------|
| Salvar rascunho | `Ctrl + S` |
| Próxima aba | `Tab` / `Enter` |
| Gerar imagens IA | Botão roxo "Gerar 9 imagens" |
| Visualizar anúncio | Botão "Olho" no topo |
| Duplicar anúncio | Menu ⋮ → "Duplicar" (para criar similar) |

---

## Resumo Visual do Fluxo

```
ZEM CALCULATOR                    UPSSELLER
─────────────                     ─────────
┌─────────────┐                   ┌─────────────────┐
│ Lista prod  │  Clica 🤖         │ Aba "Dados"     │
│  ABC123  🤖 │ ──────────────►   │ Título ✓        │
└─────────────┘                   │ Categoria ✓     │
                                  └────────┬────────┘
┌─────────────┐                            │
│ Popover     │                            ▼
│ ☑ Img 1    │                   ┌─────────────────┐
│ [Recorte]  │  Confirma       │ Aba "Preço"     │
│ ☐ Img 2    │ ──────────────► │ Preço orig ✓    │
│ [Confirmar]│                  │ Promo ✓         │
└─────────────┘                  │ Estoque [DIGITE]│
                                  └────────┬────────┘
                                           │
                                  ┌────────▼────────┐
                                  │ Aba "Descrição" │
                                  │ [Gerar com IA]  │
                                  │ [Revisar/Editar]│
                                  └────────┬────────┘
                                           │
                                  ┌────────▼────────┐
                                  │ Aba "Imagens"   │
                                  │ Seus 2 recortes │
                                  │ [Gerar 9 IA]    │
                                  │ [Selecionar 3+] │
                                  └────────┬────────┘
                                           │
                                  ┌────────▼────────┐
                                  │ [Salvar rascunho]│
                                  │ [Visualizar]    │
                                  │ [Publicar]  ◄───│
                                  └─────────────────┘
                                           │
                                           ▼
                                  ┌─────────────────┐
                                  │ Status: Em      │
                                  │ moderação ⏳    │
                                  └─────────────────┘
                                           │
                                           ▼
                                  ┌─────────────────┐
                                  │ ZEM: Marcar ✅  │
                                  │ "Anúncio criado"│
                                  └─────────────────┘
```

---

## Dica Pro: Anúncios em Lote

Para criar múltiplos anúncios simples seguidos:

1. No sistema: **Não feche** a aba UpSeller
2. Volte ao Zem Calculator → Próximo produto → 🤖
3. **Nova aba UpSeller** abre (pode ser na mesma janela)
4. Preencha → Publique → `Ctrl+W` fecha aba → Próximo
5. No final, marque todos ✅ no sistema

> Isso evita ficar abrindo/fechando UpSeller repetidamente.